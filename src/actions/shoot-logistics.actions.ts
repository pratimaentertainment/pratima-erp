'use server';

import crypto from 'crypto';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { serializePrisma } from '@/lib/serialize';
import { formatDate, formatDateTime } from '@/lib/date';
import {
  GearAllocationStatus,
  DispatchStatus,
  StaffAssignmentStatus,
  EventBookingStatus,
  AssetStatus,
  Prisma,
} from '@prisma/client';
import { z } from 'zod';
import {
  checkoutGearAction as executeCheckoutGearAction,
  checkinGearAction as executeCheckinGearAction,
  type CheckoutGearInput,
  type CheckinGearInput,
} from '@/actions/dispatch.actions';
import { RoleService } from '@/services/role.service';
import {
  updateSubEventVenueScheduleSchema,
  buildCrewCallSheetText,
  buildGoogleMapsUrl,
  hasSubEventScheduleOrLocationChanged,
  sanitizeHttpsUrl,
  type UpdateSubEventVenueScheduleInput,
} from '@/lib/utils/sub-event-schedule';
import { freelancerBankDetailsSchema } from '@/lib/validations/payment-details.schema';
import {
  canAccessSensitiveBankDetails,
  sanitizeFreelancerBankFields,
} from '@/lib/finance/bank-rbac';

const FREELANCER_ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'TENANT_OWNER',
  'STUDIO_OWNER',
  'OWNER',
  'TENANT_ADMIN',
  'ADMIN',
  'FINANCE',
  'FINANCE_MANAGER',
  'ACCOUNTANT',
]);

/**
 * Validates active tenant user session and retrieves user & tenant context.
 */
async function validateSession() {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.tenantId) {
    throw new Error('Unauthorized: No active tenant session found.');
  }

  // Resolve branch ID from user session or tenant default branch
  let branchId = user.activeBranchId || user.branchId;
  if (!branchId) {
    const branch = await prisma.branch.findFirst({
      where: { tenantId: user.tenantId, deletedAt: null, isActive: true },
      select: { id: true },
    });
    branchId = branch?.id;
  }

  return {
    tenantId: user.tenantId as string,
    userId: user.id as string,
    branchId: branchId as string,
    sessionRole: String(user.role || '').trim().toUpperCase().replace(/[\s-]+/g, '_'),
  };
}

async function authorizeFreelancerBankMutation(
  userId: string,
  sessionRole: string,
  branchId?: string
): Promise<boolean> {
  if (FREELANCER_ADMIN_ROLES.has(sessionRole)) return true;
  return RoleService.hasAnyPermission(
    userId,
    [
      { module: 'FINANCE', action: 'UPDATE' },
      { module: 'FINANCE', action: 'MANAGE' },
      { module: 'PROJECT', action: 'UPDATE' },
      { module: 'PROJECT', action: 'MANAGE' },
      { module: 'OPERATIONS', action: 'UPDATE' },
      { module: 'OPERATIONS', action: 'MANAGE' },
    ],
    branchId || undefined
  );
}

// -----------------------------------------------------------------------------
// ZOD VALIDATION SCHEMAS
// -----------------------------------------------------------------------------

const bookingIdSchema = z.string().uuid('Invalid Event Booking ID');

const allocateGearSchema = z.object({
  bookingId: z.string().uuid('Invalid Booking ID'),
  subEventId: z.string().uuid('Invalid Sub-Event ID').optional().nullable(),
  equipmentIds: z.array(z.string().uuid()).min(1, 'Select at least one equipment item'),
  assignedToUserId: z.string().uuid('Invalid crew user ID').optional().nullable(),
  checkoutNotes: z.string().optional().nullable(),
});

const createProjectFreelancerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  phone: z.string().min(6, 'Valid phone number is required'),
  whatsapp: z.string().optional().nullable(),
  specialty: z.string().min(2, 'Specialty is required (e.g. Candid Photographer)'),
  defaultDayRate: z.union([z.number().min(0), z.string(), z.null()]).optional(),
  panNumber: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
}).extend(freelancerBankDetailsSchema.shape);

const updateProjectFreelancerSchema = createProjectFreelancerSchema.extend({
  id: z.string().uuid('Invalid Freelancer ID'),
});

const assignCrewToSubEventSchema = z
  .object({
    bookingId: z.string().uuid('Invalid Booking ID'),
    subEventId: z.string().uuid('Invalid Sub-Event ID'),
    userId: z.string().uuid('Invalid crew user ID').optional().nullable(),
    freelancerId: z.string().uuid('Invalid freelancer ID').optional().nullable(),
    role: z.string().min(2, 'Role must be at least 2 characters'),
    payoutAmount: z.union([z.number().min(0), z.string(), z.null()]).optional(),
    notes: z.string().optional().nullable(),
    expectedGearList: z.string().optional().nullable(),
  })
  .refine((data) => Boolean(data.userId || data.freelancerId), {
    message: 'Either an in-house staff member or a project freelancer must be selected',
  });

const generateAndDispatchCallSheetSchema = z.object({
  bookingId: z.string().uuid('Invalid Booking ID'),
  subEventId: z.string().uuid('Invalid Sub-Event ID').optional().nullable(),
  callTime: z.union([z.string(), z.date()]),
  reportingVenue: z.string().min(2, 'Reporting venue is required'),
  googleMapsLink: z.string().optional().nullable(),
  dressCode: z.string().optional().nullable(),
  specialNotes: z.string().optional().nullable(),
  leadDirectorId: z.string().uuid('Invalid director user ID').optional().nullable(),
  targetCrewUserIds: z.array(z.string().uuid()).optional(),
});

// -----------------------------------------------------------------------------
// SERVER ACTIONS
// -----------------------------------------------------------------------------

/**
 * 1. Fetches complete shoot logistics context for a booking:
 * Event details, sub-events, assigned staff, allocated gear, and call sheets.
 */
export async function getShootLogisticsDetailsAction(bookingId: string) {
  try {
    const { tenantId, userId, sessionRole } = await validateSession();
    const canViewBankDetails = canAccessSensitiveBankDetails({ roleNames: [sessionRole] }) ||
      (await prisma.userRole
        .findMany({
          where: { userId, user: { tenantId, deletedAt: null } },
          include: { role: { select: { name: true, isSystem: true } } },
        })
        .then((roles) =>
          canAccessSensitiveBankDetails({
            roleNames: [sessionRole, ...roles.map((r) => r.role.name)],
            isSystemRole: roles.some((r) => r.role.isSystem === true),
          })
        ));
    const cleanBookingId = bookingIdSchema.parse(bookingId);

    const booking = await prisma.eventBooking.findFirst({
      where: {
        id: cleanBookingId,
        tenantId,
        deletedAt: null,
      },
      include: {
        customer: {
          select: {
            id: true,
            customerCode: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
          },
        },
        subEvents: {
          where: { deletedAt: null },
          include: {
            staffAssignments: {
              where: { deletedAt: null },
              include: {
                user: {
                  select: {
                    id: true,
                    name: true,
                    phone: true,
                    email: true,
                    designation: true,
                    skills: true,
                    employmentType: true,
                  },
                },
                freelancer: true,
                assignedBy: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
            shootGearAllocations: {
              include: {
                equipment: true,
                assignedTo: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
            callSheets: {
              include: {
                leadDirector: {
                  select: {
                    id: true,
                    name: true,
                    phone: true,
                  },
                },
                dispatchLogs: {
                  include: {
                    user: {
                      select: {
                        id: true,
                        name: true,
                      },
                    },
                  },
                  orderBy: { sentAt: 'desc' },
                },
              },
            },
          },
          orderBy: { eventDate: 'asc' },
        },
        assignments: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                phone: true,
                email: true,
                designation: true,
                employmentType: true,
              },
            },
            assignedBy: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        shootGearAllocations: {
          include: {
            equipment: true,
            assignedTo: {
              select: {
                id: true,
                name: true,
                phone: true,
              },
            },
            subEvent: {
              select: {
                id: true,
                name: true,
                eventDate: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
        callSheets: {
          include: {
            leadDirector: {
              select: {
                id: true,
                name: true,
                phone: true,
              },
            },
            dispatchLogs: {
              include: {
                user: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
              orderBy: { sentAt: 'desc' },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!booking) {
      return { success: false, error: 'Event booking not found or unauthorized.' };
    }

    // Ensure all active staff assignments have a valid magicToken for instantaneous mobile pass sharing
    for (const sub of booking.subEvents) {
      for (const sa of sub.staffAssignments) {
        if (!sa.magicToken) {
          const generatedToken = crypto.randomBytes(24).toString('hex');
          const tokenExpiresAt = sub.eventDate
            ? new Date(new Date(sub.eventDate).getTime() + 72 * 60 * 60 * 1000)
            : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
          await prisma.staffAssignment.update({
            where: { id: sa.id },
            data: {
              magicToken: generatedToken,
              tokenExpiresAt,
              isTokenRevoked: false,
            },
          });
          sa.magicToken = generatedToken;
          sa.tokenExpiresAt = tokenExpiresAt;
          sa.isTokenRevoked = false;
        }
      }
    }

    // Also fetch available active equipment, team members, and freelancers for quick assignment
    const [availableEquipment, teamMembers, freelancers] = await Promise.all([
      prisma.equipment.findMany({
        where: {
          tenantId,
          status: { not: AssetStatus.RETIRED },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.user.findMany({
        where: {
          tenantId,
          deletedAt: null,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          designation: true,
          employmentType: true,
          monthlySalary: true,
        },
        orderBy: { name: 'asc' },
      }),
      prisma.freelancer.findMany({
        where: {
          tenantId,
          deletedAt: null,
          isActive: true,
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    const sanitizedFreelancers = (freelancers || []).map((fl) =>
      sanitizeFreelancerBankFields(fl, canViewBankDetails)
    );
    const sanitizedBooking = booking
      ? {
          ...booking,
          subEvents: (booking.subEvents || []).map((se: any) => ({
            ...se,
            staffAssignments: (se.staffAssignments || []).map((asg: any) => ({
              ...asg,
              freelancer: asg.freelancer
                ? sanitizeFreelancerBankFields(asg.freelancer, canViewBankDetails)
                : null,
            })),
          })),
        }
      : booking;

    return {
      success: true,
      data: serializePrisma({
        booking: sanitizedBooking,
        availableEquipment,
        teamMembers,
        freelancers: sanitizedFreelancers,
        canViewBankDetails,
      }),
    };
  } catch (error: any) {
    console.error('[GET_SHOOT_LOGISTICS_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to fetch shoot logistics details.',
    };
  }
}

/**
 * 2. Allocates selected gear/equipment items to an event booking and optional sub-event.
 * Performs overlap conflict checking before creating allocation records.
 */
export async function allocateGearToShootAction(data: z.infer<typeof allocateGearSchema>) {
  try {
    const { tenantId, branchId } = await validateSession();
    const validated = allocateGearSchema.parse(data);

    // 1. Verify target booking exists and belongs to tenant
    const booking = await prisma.eventBooking.findFirst({
      where: { id: validated.bookingId, tenantId, deletedAt: null },
      select: { id: true, branchId: true, startDate: true, endDate: true, title: true },
    });

    if (!booking) {
      return { success: false, error: 'Target event booking not found or unauthorized.' };
    }

    const effectiveBranchId = booking.branchId || branchId;

    // 2. Validate equipment availability & detect date conflicts with overlapping shoots
    const conflictingAllocations = await prisma.shootGearAllocation.findMany({
      where: {
        tenantId,
        equipmentId: { in: validated.equipmentIds },
        status: { in: [GearAllocationStatus.ALLOCATED, GearAllocationStatus.CHECKED_OUT, GearAllocationStatus.IN_FIELD] },
        eventBookingId: { not: booking.id },
        eventBooking: {
          deletedAt: null,
          startDate: { lte: booking.endDate },
          endDate: { gte: booking.startDate },
        },
      },
      include: {
        equipment: { select: { name: true, serialNumber: true } },
        eventBooking: { select: { title: true, bookingNumber: true, startDate: true, endDate: true } },
      },
    });

    if (conflictingAllocations.length > 0) {
      const conflictNames = conflictingAllocations
        .map((c) => `${c.equipment.name} (${c.equipment.serialNumber || 'N/A'}) on "${c.eventBooking.title}"`)
        .join(', ');
      return {
        success: false,
        error: `Equipment conflict detected: The following gear is already allocated to overlapping shoots: ${conflictNames}`,
      };
    }

    // 3. Create allocation records in a transaction
    const createdAllocations = await prisma.$transaction(async (tx) => {
      const results = [];

      for (const eqId of validated.equipmentIds) {
        // Check if this equipment is already allocated for this specific booking
        const existing = await tx.shootGearAllocation.findFirst({
          where: {
            eventBookingId: booking.id,
            equipmentId: eqId,
            subEventId: validated.subEventId || null,
          },
        });

        if (existing) {
          // Update existing allocation
          const updated = await tx.shootGearAllocation.update({
            where: { id: existing.id },
            data: {
              assignedToId: validated.assignedToUserId || null,
              checkoutNotes: validated.checkoutNotes || null,
              status: GearAllocationStatus.ALLOCATED,
            },
            include: { equipment: true, assignedTo: true },
          });
          results.push(updated);
        } else {
          // Create new allocation
          const created = await tx.shootGearAllocation.create({
            data: {
              tenantId,
              branchId: effectiveBranchId,
              eventBookingId: booking.id,
              subEventId: validated.subEventId || null,
              equipmentId: eqId,
              assignedToId: validated.assignedToUserId || null,
              status: GearAllocationStatus.ALLOCATED,
              checkoutNotes: validated.checkoutNotes || null,
            },
            include: { equipment: true, assignedTo: true },
          });
          results.push(created);
        }
      }

      return results;
    });

    revalidatePath('/operations/dispatch');
    revalidatePath('/operations/bookings');
    revalidatePath(`/operations/bookings/${validated.bookingId}`);
    revalidatePath('/operations');
    revalidatePath('/dashboard');

    return {
      success: true,
      data: serializePrisma(createdAllocations),
    };
  } catch (error: any) {
    console.error('[ALLOCATE_GEAR_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to allocate equipment to shoot.',
    };
  }
}

/**
 * Deallocates or removes a piece of gear from a shoot allocation.
 */
export async function deallocateGearFromShootAction(allocationId: string) {
  try {
    const { tenantId } = await validateSession();
    if (!allocationId) throw new Error('Allocation ID is required');

    const allocation = await prisma.shootGearAllocation.findFirst({
      where: { id: allocationId, tenantId },
    });

    if (!allocation) {
      return { success: false, error: 'Gear allocation record not found.' };
    }

    await prisma.shootGearAllocation.delete({
      where: { id: allocationId },
    });

    revalidatePath('/operations/dispatch');
    revalidatePath('/operations/bookings');
    if (allocation.eventBookingId) {
      revalidatePath(`/operations/bookings/${allocation.eventBookingId}`);
    }
    revalidatePath('/operations');
    revalidatePath('/dashboard');

    return { success: true, message: 'Gear deallocated from shoot successfully.' };
  } catch (error: any) {
    console.error('[DEALLOCATE_GEAR_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to deallocate equipment.',
    };
  }
}

/**
 * 3. Assigns a crew member to a specific sub-event function with role and payout amount.
 * Synchronizes with parent event assignments automatically.
 */
export async function assignCrewToSubEventAction(data: z.infer<typeof assignCrewToSubEventSchema>) {
  try {
    const { tenantId, userId: currentUserId } = await validateSession();
    const validated = assignCrewToSubEventSchema.parse(data);

    // 1. Verify sub-event exists and belongs to this tenant and booking
    const subEvent = await prisma.subEvent.findFirst({
      where: {
        id: validated.subEventId,
        eventBookingId: validated.bookingId,
        tenantId,
        deletedAt: null,
      },
      include: {
        eventBooking: {
          select: { id: true, title: true, bookingNumber: true },
        },
      },
    });

    if (!subEvent) {
      return { success: false, error: 'Sub-event not found or unauthorized.' };
    }

    // 1B. Crew Schedule-Conflict Check (both in-house User and external Freelancer)
    const personWhere = validated.freelancerId
      ? { freelancerId: validated.freelancerId }
      : { userId: validated.userId! };

    const conflictingAssignments = await prisma.staffAssignment.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...personWhere,
        subEventId: { not: validated.subEventId },
        status: { in: [StaffAssignmentStatus.CONFIRMED, StaffAssignmentStatus.PENDING] },
        subEvent: {
          deletedAt: null,
          eventDate: subEvent.eventDate,
          eventBookingId: { not: validated.bookingId },
          eventBooking: {
            deletedAt: null,
            status: { not: EventBookingStatus.CANCELLED },
          },
        },
      },
      include: {
        user: { select: { name: true } },
        freelancer: { select: { name: true } },
        subEvent: {
          select: {
            name: true,
            eventDate: true,
            eventBooking: {
              select: { title: true, bookingNumber: true },
            },
          },
        },
      },
    });

    if (conflictingAssignments.length > 0) {
      const first = conflictingAssignments[0];
      const personName = first.freelancer?.name || first.user?.name || 'This crew member';
      const conflictList = conflictingAssignments
        .map(
          (c) =>
            `"${c.subEvent.name}" on #${c.subEvent.eventBooking.bookingNumber} (${c.subEvent.eventBooking.title})`
        )
        .join(', ');
      return {
        success: false,
        error: `Schedule Conflict: ${personName} is already booked on ${formatDate(subEvent.eventDate)} for ${conflictList}.`,
      };
    }

    // 2. Parse payout amount if provided
    let parsedPayout: Prisma.Decimal | null = null;
    if (validated.payoutAmount !== undefined && validated.payoutAmount !== null && validated.payoutAmount !== '') {
      const num = Number(validated.payoutAmount);
      if (!isNaN(num) && num >= 0) {
        parsedPayout = new Prisma.Decimal(num);
      }
    }

    // 3. Upsert staff assignment for this sub-event with audit trail
    const existingAssignment = await prisma.staffAssignment.findFirst({
      where: {
        subEventId: validated.subEventId,
        role: validated.role,
        deletedAt: null,
        ...(validated.freelancerId
          ? { freelancerId: validated.freelancerId }
          : { userId: validated.userId }),
      },
    });

    const tokenExpiresAt = subEvent.eventDate
      ? new Date(new Date(subEvent.eventDate).getTime() + 72 * 60 * 60 * 1000)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const preGeneratedToken = crypto.randomBytes(24).toString('hex');

    let assignment;
    if (existingAssignment) {
      assignment = await prisma.staffAssignment.update({
        where: { id: existingAssignment.id },
        data: {
          payoutAmount: parsedPayout,
          notes: validated.notes || null,
          expectedGearList: validated.expectedGearList?.trim() || null,
          status: StaffAssignmentStatus.CONFIRMED,
          assignedById: currentUserId,
          ...(validated.freelancerId
            ? { freelancerId: validated.freelancerId, userId: null }
            : { userId: validated.userId, freelancerId: null }),
          ...(!existingAssignment.magicToken
            ? {
                magicToken: preGeneratedToken,
                tokenExpiresAt,
                isTokenRevoked: false,
              }
            : {}),
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              phone: true,
              email: true,
              designation: true,
              employmentType: true,
            },
          },
          freelancer: true,
          assignedBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });
    } else {
      assignment = await prisma.staffAssignment.create({
        data: {
          tenantId,
          subEventId: validated.subEventId,
          userId: validated.userId || null,
          freelancerId: validated.freelancerId || null,
          role: validated.role,
          payoutAmount: parsedPayout,
          notes: validated.notes || null,
          expectedGearList: validated.expectedGearList?.trim() || null,
          status: StaffAssignmentStatus.CONFIRMED,
          assignedById: currentUserId,
          magicToken: preGeneratedToken,
          tokenExpiresAt,
          isTokenRevoked: false,
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              phone: true,
              email: true,
              designation: true,
              employmentType: true,
            },
          },
          freelancer: true,
          assignedBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });
    }

    // 4. Also ensure top-level EventAssignment exists for backward compatibility and overview rollups
    const existingEventAssignment = await prisma.eventAssignment.findFirst({
      where: {
        eventBookingId: validated.bookingId,
        role: validated.role,
        ...(validated.freelancerId
          ? { freelancerId: validated.freelancerId }
          : { userId: validated.userId }),
      },
    });

    if (!existingEventAssignment) {
      await prisma.eventAssignment.create({
        data: {
          eventBookingId: validated.bookingId,
          userId: validated.userId || null,
          freelancerId: validated.freelancerId || null,
          role: validated.role,
          agreedPayment: parsedPayout,
          notes: validated.notes || null,
          expectedGearList: validated.expectedGearList?.trim() || null,
          assignedById: currentUserId,
        },
      });
    } else {
      await prisma.eventAssignment.update({
        where: { id: existingEventAssignment.id },
        data: {
          agreedPayment: parsedPayout,
          notes: validated.notes || null,
          expectedGearList: validated.expectedGearList?.trim() || null,
          assignedById: currentUserId,
        },
      });
    }

    revalidatePath('/operations/dispatch');
    revalidatePath('/operations/bookings');
    revalidatePath(`/operations/bookings/${validated.bookingId}`);
    revalidatePath('/operations');
    revalidatePath('/dashboard');

    return {
      success: true,
      data: serializePrisma(assignment),
    };
  } catch (error: any) {
    console.error('[ASSIGN_CREW_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to assign crew member.',
    };
  }
}

/**
 * 3.1 Quick inline creation of an external project-specific freelancer
 * Zero login credentials created, zero dummy emails fabricated.
 */
export async function createProjectFreelancerAction(data: z.input<typeof createProjectFreelancerSchema>) {
  try {
    const { tenantId, userId, branchId, sessionRole } = await validateSession();
    const canManage = await authorizeFreelancerBankMutation(userId, sessionRole, branchId);
    if (!canManage) {
      return {
        success: false,
        error: 'Unauthorized: You do not have permission to add freelancers or bank details.',
      };
    }

    const validated = createProjectFreelancerSchema.parse(data);

    let dayRate: Prisma.Decimal | null = null;
    if (validated.defaultDayRate !== undefined && validated.defaultDayRate !== null && validated.defaultDayRate !== '') {
      const num = Number(validated.defaultDayRate);
      if (!isNaN(num) && num >= 0) {
        dayRate = new Prisma.Decimal(num);
      }
    }

    const freelancer = await prisma.freelancer.create({
      data: {
        tenantId,
        name: validated.name.trim(),
        phone: validated.phone.trim(),
        whatsapp: validated.whatsapp?.trim() || validated.phone.trim(),
        specialty: validated.specialty.trim(),
        defaultDayRate: dayRate,
        panNumber: validated.panNumber?.trim().toUpperCase() || null,
        bankAccountNumber: validated.bankAccountNumber ?? null,
        bankIfsc: validated.bankIfsc ?? null,
        bankName: validated.bankName ?? null,
        accountHolderName: validated.accountHolderName ?? null,
        upiId: validated.upiId ?? null,
        notes: validated.notes?.trim() || null,
        isActive: true,
      },
    });

    revalidatePath('/operations/dispatch');
    revalidatePath('/operations/bookings');
    revalidatePath('/finance/payouts');
    revalidatePath('/dashboard');

    return {
      success: true,
      data: serializePrisma(freelancer),
    };
  } catch (error: any) {
    console.error('[CREATE_PROJECT_FREELANCER_ERROR]', error);
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues[0]?.message || 'Invalid freelancer or bank details.',
      };
    }
    return {
      success: false,
      error: error?.message || 'Failed to create project freelancer.',
    };
  }
}

/**
 * 3.2 Updates an existing project freelancer's profile and payout Bank / UPI details.
 */
export async function updateProjectFreelancerAction(data: z.input<typeof updateProjectFreelancerSchema>) {
  try {
    const { tenantId, userId, branchId, sessionRole } = await validateSession();
    const canManage = await authorizeFreelancerBankMutation(userId, sessionRole, branchId);
    if (!canManage) {
      return {
        success: false,
        error: 'Unauthorized: You do not have permission to update freelancer bank or UPI details.',
      };
    }

    const validated = updateProjectFreelancerSchema.parse(data);

    const existing = await prisma.freelancer.findFirst({
      where: { id: validated.id, tenantId, deletedAt: null },
      select: { id: true },
    });

    if (!existing) {
      return { success: false, error: 'Freelancer not found or unauthorized.' };
    }

    let dayRate: Prisma.Decimal | null = null;
    if (validated.defaultDayRate !== undefined && validated.defaultDayRate !== null && validated.defaultDayRate !== '') {
      const num = Number(validated.defaultDayRate);
      if (!isNaN(num) && num >= 0) {
        dayRate = new Prisma.Decimal(num);
      }
    }

    const canEditBankFields =
      canAccessSensitiveBankDetails({ roleNames: [sessionRole] }) ||
      (await prisma.userRole
        .findMany({
          where: { userId, user: { tenantId, deletedAt: null } },
          include: { role: { select: { name: true, isSystem: true } } },
        })
        .then((roles) =>
          canAccessSensitiveBankDetails({
            roleNames: [sessionRole, ...roles.map((r) => r.role.name)],
            isSystemRole: roles.some((r) => r.role.isSystem === true),
          })
        ));

    const bankUpdateData = canEditBankFields
      ? {
          panNumber: validated.panNumber?.trim().toUpperCase() || null,
          bankAccountNumber: validated.bankAccountNumber ?? null,
          bankIfsc: validated.bankIfsc ?? null,
          bankName: validated.bankName ?? null,
          accountHolderName: validated.accountHolderName ?? null,
          upiId: validated.upiId ?? null,
        }
      : {};

    const updated = await prisma.freelancer.update({
      where: { id: existing.id },
      data: {
        name: validated.name.trim(),
        phone: validated.phone.trim(),
        whatsapp: validated.whatsapp?.trim() || validated.phone.trim(),
        specialty: validated.specialty.trim(),
        defaultDayRate: dayRate,
        ...bankUpdateData,
        notes: validated.notes?.trim() || null,
      },
    });

    revalidatePath('/operations/dispatch');
    revalidatePath('/operations/bookings');
    revalidatePath('/finance/payouts');
    revalidatePath('/dashboard');

    return {
      success: true,
      data: serializePrisma(updated),
      message: 'Freelancer details updated.',
    };
  } catch (error: any) {
    console.error('[UPDATE_PROJECT_FREELANCER_ERROR]', error);
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues[0]?.message || 'Invalid freelancer or bank details.',
      };
    }
    return {
      success: false,
      error: error?.message || 'Failed to update project freelancer.',
    };
  }
}

/**
 * 4. Generates or updates a Call Sheet for a shoot, renders a formatted WhatsApp
 * Markdown template, and records dispatch logs in the DispatchLog audit table.
 */
export async function generateAndDispatchCallSheetAction(data: z.infer<typeof generateAndDispatchCallSheetSchema>) {
  try {
    const { tenantId } = await validateSession();
    const validated = generateAndDispatchCallSheetSchema.parse(data);

    // 1. Fetch complete event booking data with relations
    const booking = await prisma.eventBooking.findFirst({
      where: { id: validated.bookingId, tenantId, deletedAt: null },
      include: {
        tenant: true,
        customer: true,
        subEvents: {
          where: { deletedAt: null },
          orderBy: [{ eventDate: 'asc' }, { startTime: 'asc' }],
          include: {
            staffAssignments: {
              where: { deletedAt: null },
              include: { user: true, freelancer: true },
            },
          },
        },
        assignments: {
          include: { user: true, freelancer: true },
        },
        shootGearAllocations: {
          include: { equipment: true, assignedTo: true },
        },
      },
    });

    if (!booking) {
      return { success: false, error: 'Event booking not found or unauthorized.' };
    }

    // Ensure all active staff assignments have a valid magicToken for instantaneous mobile pass sharing
    for (const sub of booking.subEvents) {
      for (const sa of sub.staffAssignments) {
        if (!sa.magicToken) {
          const generatedToken = crypto.randomBytes(24).toString('hex');
          const tokenExpiresAt = sub.eventDate
            ? new Date(new Date(sub.eventDate).getTime() + 72 * 60 * 60 * 1000)
            : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
          await prisma.staffAssignment.update({
            where: { id: sa.id },
            data: {
              magicToken: generatedToken,
              tokenExpiresAt,
              isTokenRevoked: false,
            },
          });
          sa.magicToken = generatedToken;
          sa.tokenExpiresAt = tokenExpiresAt;
          sa.isTokenRevoked = false;
        }
      }
    }

    const studioName =
      booking.tenant?.tradeName ||
      booking.tenant?.companyLegalName ||
      booking.tenant?.name ||
      'Pratima Photography Studio';

    const parsedCallTime = new Date(validated.callTime);
    const targetSub = validated.subEventId
      ? booking.subEvents.find((s) => s.id === validated.subEventId) || null
      : booking.subEvents[0] || null;

    const resolvedReportingVenue =
      (validated.reportingVenue || targetSub?.locationVenue || booking.location || 'Studio Location').trim() ||
      'Studio Location';
    const resolvedMapsLink =
      sanitizeHttpsUrl(validated.googleMapsLink) ||
      buildGoogleMapsUrl({
        googleMapsUrl: targetSub?.googleMapsUrl,
        venue: targetSub?.locationVenue || resolvedReportingVenue,
        address: targetSub?.venueAddress,
      });

    // 2. Upsert CallSheet record
    const existingCallSheet = await prisma.callSheet.findFirst({
      where: {
        eventBookingId: booking.id,
        subEventId: validated.subEventId || null,
      },
    });

    let callSheet;
    if (existingCallSheet) {
      callSheet = await prisma.callSheet.update({
        where: { id: existingCallSheet.id },
        data: {
          callTime: parsedCallTime,
          reportingVenue: resolvedReportingVenue,
          googleMapsLink: resolvedMapsLink,
          dressCode: validated.dressCode?.trim() || 'All Black Professional',
          specialNotes: validated.specialNotes?.trim() || null,
          leadDirectorId: validated.leadDirectorId || null,
          updatedAt: new Date(),
        },
        include: { leadDirector: true },
      });
    } else {
      callSheet = await prisma.callSheet.create({
        data: {
          tenantId,
          eventBookingId: booking.id,
          subEventId: validated.subEventId || null,
          callTime: parsedCallTime,
          reportingVenue: resolvedReportingVenue,
          googleMapsLink: resolvedMapsLink,
          dressCode: validated.dressCode?.trim() || 'All Black Professional',
          specialNotes: validated.specialNotes?.trim() || null,
          leadDirectorId: validated.leadDirectorId || null,
        },
        include: { leadDirector: true },
      });
    }

    // 3. Compile Crew List with BYOG, Employment Types, Assignment Notes & Magic Tokens
    interface CrewDetails {
      name: string;
      role: string;
      phone: string;
      employmentType: string | null;
      expectedGearList: string | null;
      isFreelancer: boolean;
      assignmentNote: string | null;
      magicToken: string | null;
      assignedSubEvent: (typeof booking.subEvents)[number] | null;
    }

    const crewMap = new Map<string, CrewDetails>();

    // If sub-event specified, prioritize sub-event staff
    if (validated.subEventId && targetSub) {
      targetSub.staffAssignments.forEach((sa) => {
        const crewPerson = sa.freelancer || sa.user;
        if (crewPerson) {
          crewMap.set(crewPerson.id, {
            name: crewPerson.name || 'Crew Member',
            role: sa.role,
            phone: crewPerson.phone || '',
            employmentType: sa.freelancer ? 'FREELANCE' : (sa.user?.employmentType || null),
            expectedGearList: sa.expectedGearList || null,
            isFreelancer: Boolean(sa.freelancerId || sa.freelancer),
            assignmentNote: sa.notes || null,
            magicToken: sa.magicToken || null,
            assignedSubEvent: targetSub,
          });
        }
      });
    } else {
      // General booking level assignments
      booking.assignments.forEach((asg) => {
        const asgPerson = asg.freelancer || asg.user;
        if (asgPerson) {
          crewMap.set(asgPerson.id, {
            name: asgPerson.name || 'Crew Member',
            role: asg.role,
            phone: asgPerson.phone || '',
            employmentType: asg.freelancer ? 'FREELANCE' : (asg.user?.employmentType || null),
            expectedGearList: asg.expectedGearList || null,
            isFreelancer: Boolean(asg.freelancerId || asg.freelancer),
            assignmentNote: asg.notes || null,
            magicToken: null,
            assignedSubEvent: targetSub,
          });
        }
      });

      // Also include sub-event crew if not in top-level (scoped to their first assigned function)
      booking.subEvents.forEach((sub) => {
        sub.staffAssignments.forEach((sa) => {
          const crewPerson = sa.freelancer || sa.user;
          if (crewPerson && !crewMap.has(crewPerson.id)) {
            crewMap.set(crewPerson.id, {
              name: crewPerson.name || 'Crew Member',
              role: sa.role,
              phone: crewPerson.phone || '',
              employmentType: sa.freelancer ? 'FREELANCE' : (sa.user?.employmentType || null),
              expectedGearList: sa.expectedGearList || null,
              isFreelancer: Boolean(sa.freelancerId || sa.freelancer),
              assignmentNote: sa.notes || null,
              magicToken: sa.magicToken || null,
              assignedSubEvent: sub,
            });
          }
        });
      });
    }

    const crewListFormatted =
      crewMap.size > 0
        ? Array.from(crewMap.values())
            .map((c) => `  • *${c.role.replace(/_/g, ' ')}:* ${c.name} (${c.phone || 'No Phone'})`)
            .join('\n')
        : '  • _No crew assigned yet_';

    // 4. Compile Studio Gear Packing List
    const gearListFormatted =
      booking.shootGearAllocations.length > 0
        ? booking.shootGearAllocations
            .map((g) => {
              const assignedName = g.assignedTo?.name ? ` [Custodian: ${g.assignedTo.name}]` : '';
              return `  • *${g.equipment.name}* (${g.equipment.brand || ''} ${g.equipment.modelNumber || ''})${assignedName}`;
            })
            .join('\n')
        : '  • _Standard studio kit_';

    // Compile BYOG Checklist across freelancers
    const byogCrewMembers = Array.from(crewMap.values()).filter(
      (c) => c.expectedGearList && c.expectedGearList.trim()
    );

    const byogSummaryFormatted =
      byogCrewMembers.length > 0
        ? byogCrewMembers
            .map((c) => {
              const items = c.expectedGearList!
                .trim()
                .split('\n')
                .map((l) => {
                  const t = l.trim();
                  return t.startsWith('•') || t.startsWith('-') ? `    ${t}` : `    - ${t}`;
                })
                .join('\n');
              return `  • *${c.name} (${c.role.replace(/_/g, ' ')} - BYOG):*\n${items}`;
            })
            .join('\n')
        : null;

    // 5. Construct Shared Summary Call Sheet Message using SubEvent Single Source of Truth
    const clientName = `${booking.customer?.firstName || ''} ${booking.customer?.lastName || ''}`.trim() || 'Valued Client';
    const clientPhone = booking.customer?.phone || null;
    const summaryDateFormatted = formatDate(targetSub?.eventDate || booking.startDate, 'dd MMMM yyyy');
    const summaryGearBlock = [
      byogSummaryFormatted ? `🎒 *REQUIRED GEAR TO BRING (BYOG):*\n${byogSummaryFormatted}` : '',
      `📦 *STUDIO GEAR TO DISPATCH / COLLECT:*\n${gearListFormatted}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const whatsappMessage = buildCrewCallSheetText({
      studioName,
      bookingTitle: booking.title,
      bookingNumber: booking.bookingNumber,
      clientName,
      clientPhone,
      functionName: targetSub?.name || booking.title,
      shootDateFormatted: summaryDateFormatted,
      callTime: targetSub?.startTime || formatDateTime(parsedCallTime, 'HH:mm'),
      packUpTime: targetSub?.endTime || '18:00',
      eventStartTime: targetSub?.eventStartTime || null,
      venue: targetSub?.locationVenue || callSheet.reportingVenue,
      venueAddress: targetSub?.venueAddress || null,
      googleMapsUrl: targetSub?.googleMapsUrl || callSheet.googleMapsLink,
      crewReportingNote: targetSub?.crewReportingNote || null,
      crewRosterLines: crewListFormatted,
      tailoredGearSection: summaryGearBlock,
      specialNotes: callSheet.specialNotes,
      dressCode: callSheet.dressCode,
      leadDirectorName: callSheet.leadDirector?.name || null,
    });

    // 6. Generate Direct Click-to-Chat WhatsApp URLs and log in DispatchLog
    const targetIds = validated.targetCrewUserIds && validated.targetCrewUserIds.length > 0
      ? validated.targetCrewUserIds
      : Array.from(crewMap.keys());

    const directWhatsAppUrls: Array<{ userId: string; name: string; phone: string; url: string }> = [];
    const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '');

    for (const userId of targetIds) {
      const crew = crewMap.get(userId);
      if (!crew || !crew.phone) continue;

      let cleanPhone = crew.phone.replace(/\D/g, '');
      if (cleanPhone.length === 10) {
        cleanPhone = `91${cleanPhone}`;
      } else if (cleanPhone.startsWith('0') && cleanPhone.length === 11) {
        cleanPhone = `91${cleanPhone.slice(1)}`;
      }

      const isFreelancer =
        crew.employmentType === 'FREELANCE' || crew.employmentType === 'FREELANCER';
      const hasByog = Boolean(crew.expectedGearList && crew.expectedGearList.trim());

      // Tailored Gear Section for this specific crew recipient:
      let tailoredGearSection = '';

      if (hasByog) {
        const byogLines = crew.expectedGearList!
          .trim()
          .split('\n')
          .map((l) => {
            const t = l.trim();
            return t.startsWith('•') || t.startsWith('-') ? `  ${t}` : `  - ${t}`;
          })
          .join('\n');
        tailoredGearSection += `🎒 *Required Gear to Bring (BYOG):*\n${byogLines}\n\n`;
      } else if (isFreelancer) {
        tailoredGearSection += `🎒 *Required Gear to Bring (BYOG):*\n  - Standard professional ${crew.role.replace(/_/g, ' ')} kit & backup cards\n\n`;
      }

      // Check if any studio gear was specifically assigned to this user
      const userStudioGear = booking.shootGearAllocations.filter(
        (g) => g.assignedToId === userId
      );

      if (userStudioGear.length > 0) {
        tailoredGearSection += `📦 *Studio Gear to Collect:*\n${userStudioGear
          .map((g) => `  • *${g.equipment.name}* (${g.equipment.brand || ''} ${g.equipment.modelNumber || ''})`)
          .join('\n')}`;
      } else if (hasByog || isFreelancer) {
        tailoredGearSection += `📦 *Studio Gear to Collect:* None (Self-Equipped as contracted above)`;
      } else {
        tailoredGearSection += `📦 *Studio Gear to Collect:*\n${gearListFormatted}`;
      }

      const crewSub = crew.assignedSubEvent || targetSub;
      const crewMagicUrl = crew.magicToken
        ? appOrigin
          ? `${appOrigin}/portal/crew/${crew.magicToken}`
          : `/portal/crew/${crew.magicToken}`
        : null;

      const recipientPersonalMessage = buildCrewCallSheetText({
        studioName,
        bookingTitle: booking.title,
        bookingNumber: booking.bookingNumber,
        clientName,
        clientPhone,
        functionName: crewSub?.name || booking.title,
        shootDateFormatted: formatDate(crewSub?.eventDate || booking.startDate, 'dd MMMM yyyy'),
        callTime: crewSub?.startTime || formatDateTime(parsedCallTime, 'HH:mm'),
        packUpTime: crewSub?.endTime || '18:00',
        eventStartTime: crewSub?.eventStartTime || null,
        venue: crewSub?.locationVenue || callSheet.reportingVenue,
        venueAddress: crewSub?.venueAddress || null,
        googleMapsUrl: crewSub?.googleMapsUrl || callSheet.googleMapsLink,
        crewReportingNote: crewSub?.crewReportingNote || null,
        assignmentNote: crew.assignmentNote,
        roleLabel: crew.role.replace(/_/g, ' '),
        recipientName: crew.name,
        crewRosterLines: crewListFormatted,
        tailoredGearSection,
        specialNotes: callSheet.specialNotes,
        dressCode: callSheet.dressCode,
        leadDirectorName: callSheet.leadDirector?.name || null,
        magicLinkUrl: crewMagicUrl,
      });

      const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(recipientPersonalMessage)}`;
      directWhatsAppUrls.push({
        userId,
        name: crew.name,
        phone: cleanPhone,
        url: waUrl,
      });

      // Write immutable dispatch audit log (DispatchLog.userId references User FK, so skip external Freelancer rows)
      if (!crew.isFreelancer) {
        await prisma.dispatchLog.create({
          data: {
            tenantId,
            callSheetId: callSheet.id,
            userId,
            channel: 'WHATSAPP',
            phone: cleanPhone,
            message: recipientPersonalMessage,
            status: DispatchStatus.SENT,
            sentAt: new Date(),
          },
        });
      }
    }

    revalidatePath('/operations/dispatch');
    revalidatePath('/operations/bookings');
    revalidatePath(`/operations/bookings/${booking.id}`);
    revalidatePath('/operations');
    revalidatePath('/dashboard');
    revalidatePath('/portal');

    return {
      success: true,
      data: serializePrisma({
        callSheet,
        whatsappMessage,
        directWhatsAppUrls,
        dispatchesCount: directWhatsAppUrls.length,
      }),
    };
  } catch (error: any) {
    console.error('[GENERATE_CALL_SHEET_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to generate and dispatch call sheet.',
    };
  }
}

/**
 * 5. Fetches all upcoming confirmed and blocked shoots with quick allocation indicators.
 */
export async function getUpcomingShootsAction() {
  try {
    const { tenantId } = await validateSession();
    const bookings = await prisma.eventBooking.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: { in: ['CONFIRMED', 'BLOCKED'] },
      },
      include: {
        customer: {
          select: {
            id: true,
            customerCode: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
          },
        },
        subEvents: {
          where: { deletedAt: null },
          select: {
            id: true,
            name: true,
            eventDate: true,
            startTime: true,
            endTime: true,
            locationVenue: true,
            staffAssignments: {
              where: { deletedAt: null },
              select: { id: true, role: true, userId: true, freelancerId: true, payoutAmount: true, assignedById: true },
            },
            shootGearAllocations: {
              select: { id: true, equipmentId: true },
            },
          },
          orderBy: { eventDate: 'asc' },
        },
        assignments: {
          select: { id: true, role: true, userId: true, freelancerId: true },
        },
        shootGearAllocations: {
          select: { id: true, equipmentId: true, status: true },
        },
        callSheets: {
          select: { id: true, callTime: true, reportingVenue: true },
        },
      },
      orderBy: { startDate: 'asc' },
    });

    return { success: true, data: serializePrisma(bookings) };
  } catch (error: any) {
    console.error('[GET_UPCOMING_SHOOTS_ERROR]', error);
    return { success: false, error: error?.message || 'Failed to fetch upcoming shoots' };
  }
}

/**
 * 7. Updates a single SubEvent's Venue, Google Maps Link, Call/Pack-up/Muhurat times,
 * and private Crew Reporting Note as the single source of truth across Studio & Portals.
 */
export async function updateSubEventVenueScheduleAction(
  input: UpdateSubEventVenueScheduleInput
) {
  try {
    const { tenantId, userId, branchId } = await validateSession();

    const hasPerm = await RoleService.hasAnyPermission(
      userId,
      [
        { module: 'PROJECT', action: 'UPDATE' },
        { module: 'PROJECT', action: 'MANAGE' },
        { module: 'Projects', action: 'Update' },
        { module: 'OPERATIONS', action: 'UPDATE' },
        { module: 'OPERATIONS', action: 'MANAGE' },
        { module: 'SHOOT', action: 'UPDATE' },
      ],
      branchId || undefined
    );

    if (!hasPerm) {
      return {
        success: false,
        error: 'Unauthorized: You do not have permission to edit shoot venues or timings.',
      };
    }

    const validated = updateSubEventVenueScheduleSchema.parse(input);

    const existing = await prisma.subEvent.findFirst({
      where: { id: validated.subEventId, tenantId, deletedAt: null },
      include: {
        eventBooking: {
          select: { id: true, customerId: true },
        },
      },
    });

    if (!existing) {
      return { success: false, error: 'Sub-event function not found or unauthorized.' };
    }

    const detailsChanged = hasSubEventScheduleOrLocationChanged(existing, validated);

    const updated = await prisma.subEvent.update({
      where: { id: existing.id },
      data: {
        startTime: validated.callTime,
        endTime: validated.packUpTime,
        eventStartTime: validated.eventStartTime,
        locationVenue: validated.venue,
        venueAddress: validated.address,
        googleMapsUrl: validated.googleMapsUrl,
        crewReportingNote: validated.crewReportingNote,
        ...(detailsChanged ? { scheduleUpdatedAt: new Date() } : {}),
      },
    });

    revalidatePath(`/operations/bookings/${existing.eventBookingId}`);
    revalidatePath('/operations/bookings');
    revalidatePath('/operations/dispatch');
    revalidatePath('/operations/calendar');
    revalidatePath('/customers');
    if (existing.eventBooking?.customerId) {
      revalidatePath(`/customers/${existing.eventBooking.customerId}`);
    }
    revalidatePath('/portal');

    return {
      success: true,
      data: serializePrisma(updated),
      message: 'Function venue & schedule updated.',
    };
  } catch (error: any) {
    console.error('[UPDATE_SUB_EVENT_VENUE_SCHEDULE_ERROR]', error);
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues[0]?.message || 'Invalid venue or schedule details.',
      };
    }
    return {
      success: false,
      error: error?.message || 'Failed to update function venue & schedule.',
    };
  }
}

/**
 * 6. Unassigns / removes a crew member from a sub-event function.
 */
export async function unassignCrewFromSubEventAction(assignmentId: string) {
  try {
    const { tenantId } = await validateSession();
    if (!assignmentId) throw new Error('Assignment ID is required');

    const assignment = await prisma.staffAssignment.findFirst({
      where: { id: assignmentId, tenantId },
      include: {
        subEvent: {
          select: { eventBookingId: true },
        },
      },
    });

    if (!assignment) {
      return { success: false, error: 'Staff assignment record not found.' };
    }

    await prisma.staffAssignment.update({
      where: { id: assignmentId },
      data: { deletedAt: new Date() },
    });

    revalidatePath('/operations/dispatch');
    revalidatePath('/operations/bookings');
    if (assignment.subEvent?.eventBookingId) {
      revalidatePath(`/operations/bookings/${assignment.subEvent.eventBookingId}`);
    }
    revalidatePath('/operations');
    revalidatePath('/dashboard');

    return { success: true, message: 'Crew member unassigned successfully.' };
  } catch (error: any) {
    console.error('[UNASSIGN_CREW_ERROR]', error);
    return { success: false, error: error?.message || 'Failed to unassign crew member.' };
  }
}

/**
 * 7. Dispatches & checks out gear for a shoot (forwards to configurable dispatch engine).
 */
export async function checkoutGearAction(input: CheckoutGearInput) {
  return executeCheckoutGearAction(input);
}

/**
 * 8. Checks in & returns gear from a shoot (forwards to configurable dispatch engine).
 */
export async function checkinGearAction(input: CheckinGearInput) {
  return executeCheckinGearAction(input);
}

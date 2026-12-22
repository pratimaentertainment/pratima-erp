'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { serializePrisma } from '@/lib/serialize';
import { IngestionStatus, PayoutStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { AccountingSyncService } from '@/services/accounting-sync.service';

/**
 * Validates active tenant user session and retrieves user & tenant context.
 */
async function validateSession() {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.tenantId) {
    throw new Error('Unauthorized: No active tenant session found.');
  }

  return {
    tenantId: user.tenantId as string,
    userId: user.id as string,
  };
}

// -----------------------------------------------------------------------------
// ZOD VALIDATION SCHEMAS
// -----------------------------------------------------------------------------

const logDataHandoverSchema = z.object({
  eventBookingId: z.string().uuid('Invalid Event Booking ID'),
  subEventId: z.string().uuid('Invalid Sub-Event ID').optional().nullable(),
  handedOverById: z.string().uuid('Select who handed over the raw media'),
  primaryStoragePath: z.string().min(2, 'Primary storage or NAS path is required'),
  backupStoragePath: z.string().optional().nullable(),
  totalSizeGb: z.coerce.number().min(0, 'Total size cannot be negative').optional().nullable(),
  ingestionNotes: z.string().optional().nullable(),
});

const verifyDataAndTriggerPayoutSchema = z.object({
  jobId: z.string().uuid('Invalid Data Ingestion Job ID'),
  verifiedSizeGb: z.coerce.number().min(0).optional().nullable(),
  backupStoragePath: z.string().optional().nullable(),
  verificationNotes: z.string().optional().nullable(),
});

const updateIngestionStatusSchema = z.object({
  jobId: z.string().uuid('Invalid Data Ingestion Job ID'),
  status: z.nativeEnum(IngestionStatus),
  notes: z.string().optional().nullable(),
});

const recordBookingRawBackupSchema = z.object({
  bookingId: z.string().uuid('Invalid Event Booking ID'),
  subEventId: z.string().uuid('Invalid Sub-Event ID').optional().nullable(),
  primaryStoragePath: z.string().min(2, 'Primary storage / SSD / Drive path is required'),
  backupStoragePath: z.string().optional().nullable(),
  totalSizeGb: z.coerce.number().min(0, 'Total size cannot be negative').optional().nullable(),
  notes: z.string().optional().nullable(),
  handedOverByUserId: z.string().uuid('Invalid staff user ID').optional().nullable(),
});

// -----------------------------------------------------------------------------
// SERVER ACTIONS
// -----------------------------------------------------------------------------

/**
 * 1. Fetches complete Data Ingestion Desk data:
 * - Active / Recent Bookings with crew roster
 * - Data Ingestion Jobs queue
 * - Active Team Members / Freelancers
 */
export async function getIngestionDeskDataAction() {
  try {
    const { tenantId } = await validateSession();

    const [bookings, jobs, teamMembers] = await Promise.all([
      // Bookings that have started, confirmed, or in progress
      prisma.eventBooking.findMany({
        where: {
          tenantId,
          deletedAt: null,
          status: { in: ['CONFIRMED', 'BLOCKED'] },
        },
        include: {
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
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
                      employmentType: true,
                    },
                  },
                  freelancer: {
                    select: {
                      id: true,
                      name: true,
                      phone: true,
                      specialty: true,
                    },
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
                  employmentType: true,
                },
              },
              freelancer: {
                select: {
                  id: true,
                  name: true,
                  phone: true,
                  specialty: true,
                },
              },
            },
          },
          dataIngestionJobs: {
            where: { deletedAt: null },
            include: {
              handedOverBy: { select: { id: true, name: true } },
              receivedBy: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { startDate: 'desc' },
        take: 30,
      }),

      // Data Ingestion Jobs (Queue)
      prisma.dataIngestionJob.findMany({
        where: {
          tenantId,
          deletedAt: null,
        },
        include: {
          eventBooking: {
            select: {
              id: true,
              bookingNumber: true,
              title: true,
              startDate: true,
              customer: {
                select: { firstName: true, lastName: true },
              },
            },
          },
          subEvent: {
            select: {
              id: true,
              name: true,
              eventDate: true,
            },
          },
          handedOverBy: {
            select: {
              id: true,
              name: true,
              phone: true,
              employmentType: true,
            },
          },
          receivedBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),

      // Team Members / Freelancers for assignment selection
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
          employmentType: true,
          designation: true,
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    return {
      success: true,
      data: serializePrisma({
        bookings,
        jobs,
        teamMembers,
      }),
    };
  } catch (error: any) {
    console.error('[GET_INGESTION_DESK_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to fetch Data Ingestion Desk data.',
    };
  }
}

/**
 * 2. Logs physical or digital raw media handover from a crew member/freelancer to the studio.
 * Creates a DataIngestionJob in PENDING or COPYING status.
 */
export async function logDataHandoverAction(input: z.infer<typeof logDataHandoverSchema>) {
  try {
    const { tenantId, userId: currentUserId } = await validateSession();
    const validated = logDataHandoverSchema.parse(input);

    // 1. Verify EventBooking belongs to tenant
    const booking = await prisma.eventBooking.findFirst({
      where: { id: validated.eventBookingId, tenantId, deletedAt: null },
      select: { id: true, title: true, bookingNumber: true, rawDataStatus: true },
    });

    if (!booking) {
      return { success: false, error: 'Target event booking not found or unauthorized.' };
    }

    // 2. Idempotent upsert-like check for matching in-flight handover
    const existingHandover = await prisma.dataIngestionJob.findFirst({
      where: {
        tenantId,
        eventBookingId: validated.eventBookingId,
        subEventId: validated.subEventId || null,
        handedOverById: validated.handedOverById,
        deletedAt: null,
        status: { in: [IngestionStatus.PENDING, IngestionStatus.COPYING] },
      },
      orderBy: { createdAt: 'desc' },
    });

    const job = existingHandover
      ? await prisma.dataIngestionJob.update({
          where: { id: existingHandover.id },
          data: {
            receivedById: currentUserId,
            primaryStoragePath: validated.primaryStoragePath.trim(),
            backupStoragePath: validated.backupStoragePath?.trim() || existingHandover.backupStoragePath,
            totalSizeGb:
              validated.totalSizeGb !== undefined && validated.totalSizeGb !== null
                ? Number(validated.totalSizeGb)
                : existingHandover.totalSizeGb,
            status: IngestionStatus.COPYING,
            ingestionNotes: validated.ingestionNotes?.trim() || existingHandover.ingestionNotes,
          },
          include: {
            eventBooking: { select: { bookingNumber: true, title: true } },
            handedOverBy: { select: { name: true } },
          },
        })
      : await prisma.dataIngestionJob.create({
          data: {
            tenantId,
            eventBookingId: validated.eventBookingId,
            subEventId: validated.subEventId || null,
            handedOverById: validated.handedOverById,
            receivedById: currentUserId,
            primaryStoragePath: validated.primaryStoragePath.trim(),
            backupStoragePath: validated.backupStoragePath?.trim() || null,
            totalSizeGb: validated.totalSizeGb ? Number(validated.totalSizeGb) : null,
            status: IngestionStatus.COPYING,
            ingestionNotes: validated.ingestionNotes?.trim() || null,
          },
          include: {
            eventBooking: { select: { bookingNumber: true, title: true } },
            handedOverBy: { select: { name: true } },
          },
        });

    revalidatePath('/operations/data-ingestion');
    revalidatePath('/operations/bookings');
    revalidatePath(`/operations/bookings/${validated.eventBookingId}`);
    revalidatePath('/operations/dispatch');
    revalidatePath('/operations');

    return {
      success: true,
      message: `Media handover logged from ${job.handedOverBy?.name || 'crew member'} for #${job.eventBooking.bookingNumber}.`,
      data: serializePrisma(job),
    };
  } catch (error: any) {
    console.error('[LOG_DATA_HANDOVER_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to log media handover.',
    };
  }
}

/**
 * 3. Verifies raw media integrity, marks DataIngestionJob as VERIFIED,
 * marks StaffAssignment as ELIGIBLE_FOR_PAYMENT, and posts the double-entry
 * accounting liability voucher via AccountingSyncService.
 */
export async function verifyDataAndTriggerPayoutAction(input: z.infer<typeof verifyDataAndTriggerPayoutSchema>) {
  try {
    const { tenantId, userId: currentUserId } = await validateSession();
    const validated = verifyDataAndTriggerPayoutSchema.parse(input);

    let voucherResult: any = null;

    // Execute atomic transaction for Data Verification + Payout Eligibility + Accounting Voucher
    const updatedJob = await prisma.$transaction(async (tx) => {
      // 1. Fetch Ingestion Job
      const job = await tx.dataIngestionJob.findFirst({
        where: { id: validated.jobId, tenantId, deletedAt: null },
        include: {
          eventBooking: true,
          subEvent: true,
          handedOverBy: true,
        },
      });

      if (!job) {
        throw new Error('Data ingestion job not found or unauthorized.');
      }

      // 2. Update Ingestion Job to VERIFIED
      const verifiedJob = await tx.dataIngestionJob.update({
        where: { id: job.id },
        data: {
          status: IngestionStatus.VERIFIED,
          receivedById: currentUserId,
          backupStoragePath: validated.backupStoragePath?.trim() || job.backupStoragePath,
          totalSizeGb: validated.verifiedSizeGb !== undefined && validated.verifiedSizeGb !== null
            ? Number(validated.verifiedSizeGb)
            : job.totalSizeGb,
          ingestionNotes: validated.verificationNotes?.trim()
            ? `${job.ingestionNotes ? `${job.ingestionNotes}\n` : ''}[Verified]: ${validated.verificationNotes.trim()}`
            : job.ingestionNotes,
        },
      });

      // 2.5 Sync EventBooking raw data verification status
      await tx.eventBooking.update({
        where: { id: job.eventBookingId },
        data: {
          rawDataStatus: 'VERIFIED',
          rawDataBackedUpAt: job.eventBooking.rawDataBackedUpAt || new Date(),
          ...(validated.backupStoragePath?.trim() || job.primaryStoragePath
            ? {
                rawDataNotes: [
                  job.primaryStoragePath ? `Primary: ${job.primaryStoragePath}` : null,
                  validated.backupStoragePath?.trim() || job.backupStoragePath
                    ? `Backup: ${validated.backupStoragePath?.trim() || job.backupStoragePath}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' | '),
              }
            : {}),
          ...(job.eventBooking.journeyStatus === 'BOOKED' || job.eventBooking.journeyStatus === 'SHOOT_COMPLETED'
            ? { journeyStatus: 'SELECTION_PENDING' }
            : {}),
        },
      });

      // 3. Find ALL matching assignments for the user who handed over raw media
      if (job.handedOverById) {
        const targetStaffAssignments = await tx.staffAssignment.findMany({
          where: {
            tenantId,
            deletedAt: null,
            userId: job.handedOverById,
            ...(job.subEventId
              ? { subEventId: job.subEventId }
              : { subEvent: { eventBookingId: job.eventBookingId, deletedAt: null } }),
          },
        });

        const targetEventAssignment = await tx.eventAssignment.findFirst({
          where: {
            eventBookingId: job.eventBookingId,
            userId: job.handedOverById,
          },
        });

        if (targetStaffAssignments.length > 0) {
          for (const sa of targetStaffAssignments) {
            const payoutNum = Number(sa.payoutAmount ?? 0);
            let resolvedVoucherId = sa.voucherId || null;

            if (!resolvedVoucherId && payoutNum > 0) {
              try {
                const res = await AccountingSyncService.syncFreelancerPayoutToAccounts({
                  assignmentId: sa.id,
                  assignmentType: 'STAFF',
                  payoutAmount: payoutNum,
                  tenantId,
                  userId: currentUserId,
                  tx,
                });
                voucherResult = res;
                resolvedVoucherId = res?.voucher?.id || null;
              } catch (accErr: any) {
                console.warn('[ACC_SYNC_NOTICE]', accErr?.message);
              }
            }

            await tx.staffAssignment.update({
              where: { id: sa.id },
              data: {
                ...(sa.payoutStatus !== PayoutStatus.PAID
                  ? { payoutStatus: PayoutStatus.ELIGIBLE_FOR_PAYMENT }
                  : {}),
                ...(resolvedVoucherId && !sa.voucherId ? { voucherId: resolvedVoucherId } : {}),
              },
            });
          }

          if (targetEventAssignment && targetEventAssignment.payoutStatus !== PayoutStatus.PAID) {
            await tx.eventAssignment.update({
              where: { id: targetEventAssignment.id },
              data: { payoutStatus: PayoutStatus.ELIGIBLE_FOR_PAYMENT },
            });
          }
        } else if (targetEventAssignment) {
          let resolvedVoucherId = targetEventAssignment.voucherId || null;
          if (!resolvedVoucherId && Number(targetEventAssignment.agreedPayment ?? 0) > 0) {
            try {
              voucherResult = await AccountingSyncService.syncFreelancerPayoutToAccounts({
                assignmentId: targetEventAssignment.id,
                assignmentType: 'EVENT',
                tenantId,
                userId: currentUserId,
                tx,
              });
              resolvedVoucherId = voucherResult?.voucher?.id || null;
            } catch (accErr: any) {
              console.warn('[ACC_SYNC_NOTICE]', accErr?.message);
            }
          }

          await tx.eventAssignment.update({
            where: { id: targetEventAssignment.id },
            data: {
              ...(targetEventAssignment.payoutStatus !== PayoutStatus.PAID
                ? { payoutStatus: PayoutStatus.ELIGIBLE_FOR_PAYMENT }
                : {}),
              ...(resolvedVoucherId ? { voucherId: resolvedVoucherId } : {}),
            },
          });
        }
      }

      return verifiedJob;
    });

    revalidatePath('/operations/data-ingestion');
    revalidatePath('/operations/bookings');
    revalidatePath(`/operations/bookings/${updatedJob.eventBookingId}`);
    revalidatePath('/finance/payouts');
    revalidatePath('/finance/vouchers');
    revalidatePath('/operations/dispatch');
    revalidatePath('/operations');
    revalidatePath('/dashboard');

    const voucherNumber = voucherResult?.voucher?.voucherNumber;

    return {
      success: true,
      message: voucherNumber
        ? `Media verified successfully! Finance journal voucher #${voucherNumber} posted and freelancer marked eligible for payout.`
        : 'Media verified successfully and marked eligible for payment.',
      data: serializePrisma(updatedJob),
    };
  } catch (error: any) {
    console.error('[VERIFY_DATA_PAYOUT_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to verify media and trigger payout.',
    };
  }
}

/**
 * 4. Updates Ingestion Job status manually (e.g. mark CORRUPT, MISSING, or COPYING).
 */
export async function updateIngestionStatusAction(input: z.infer<typeof updateIngestionStatusSchema>) {
  try {
    const { tenantId, userId: currentUserId } = await validateSession();
    const validated = updateIngestionStatusSchema.parse(input);

    const job = await prisma.dataIngestionJob.findFirst({
      where: { id: validated.jobId, tenantId, deletedAt: null },
    });

    if (!job) {
      return { success: false, error: 'Data ingestion job not found or unauthorized.' };
    }

    const updated = await prisma.dataIngestionJob.update({
      where: { id: job.id },
      data: {
        status: validated.status,
        receivedById: currentUserId,
        ingestionNotes: validated.notes?.trim()
          ? `${job.ingestionNotes ? `${job.ingestionNotes}\n` : ''}[${validated.status}]: ${validated.notes.trim()}`
          : job.ingestionNotes,
      },
    });

    revalidatePath('/operations/data-ingestion');
    return {
      success: true,
      message: `Job status updated to ${validated.status}.`,
      data: serializePrisma(updated),
    };
  } catch (error: any) {
    console.error('[UPDATE_INGESTION_STATUS_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to update ingestion status.',
    };
  }
}

/**
 * 5. Unified Booking Command Center Raw Backup & Payout Unlock Action:
 * Idempotently upserts a VERIFIED DataIngestionJob, syncs EventBooking rawDataStatus,
 * advances journeyStatus to SELECTION_PENDING if early-stage, marks ALL assigned crew
 * (both In-House Staff and External Freelancers) as ELIGIBLE_FOR_PAYMENT, and posts
 * idempotent EXPENSE accrual vouchers via AccountingSyncService.
 */
export async function recordBookingRawBackupAndUnlockPayoutsAction(
  input: z.infer<typeof recordBookingRawBackupSchema>
) {
  try {
    const { tenantId, userId: currentUserId } = await validateSession();
    const validated = recordBookingRawBackupSchema.parse(input);

    const result = await prisma.$transaction(async (tx) => {
      const booking = await tx.eventBooking.findFirst({
        where: { id: validated.bookingId, tenantId, deletedAt: null },
        include: {
          subEvents: {
            where: { deletedAt: null },
            include: {
              staffAssignments: {
                where: { deletedAt: null },
              },
            },
          },
          assignments: true,
        },
      });

      if (!booking) {
        throw new Error('Event booking not found or access denied.');
      }

      const primaryPath = validated.primaryStoragePath.trim();
      const backupPath = validated.backupStoragePath?.trim() || null;
      const cleanNotes = validated.notes?.trim() || null;
      const sizeGb =
        validated.totalSizeGb !== undefined && validated.totalSizeGb !== null
          ? Number(validated.totalSizeGb)
          : null;

      // 1. Idempotent upsert of DataIngestionJob (booking + optional subEvent)
      const existingJob = await tx.dataIngestionJob.findFirst({
        where: {
          tenantId,
          eventBookingId: booking.id,
          subEventId: validated.subEventId || null,
          deletedAt: null,
        },
        orderBy: { createdAt: 'desc' },
      });

      const job = existingJob
        ? await tx.dataIngestionJob.update({
            where: { id: existingJob.id },
            data: {
              status: IngestionStatus.VERIFIED,
              receivedById: currentUserId,
              handedOverById:
                validated.handedOverByUserId || existingJob.handedOverById || currentUserId,
              primaryStoragePath: primaryPath,
              backupStoragePath: backupPath ?? existingJob.backupStoragePath,
              totalSizeGb: sizeGb !== null ? sizeGb : existingJob.totalSizeGb,
              ingestionNotes: cleanNotes || existingJob.ingestionNotes,
            },
          })
        : await tx.dataIngestionJob.create({
            data: {
              tenantId,
              eventBookingId: booking.id,
              subEventId: validated.subEventId || null,
              handedOverById: validated.handedOverByUserId || currentUserId,
              receivedById: currentUserId,
              primaryStoragePath: primaryPath,
              backupStoragePath: backupPath,
              totalSizeGb: sizeGb,
              status: IngestionStatus.VERIFIED,
              ingestionNotes: cleanNotes,
            },
          });

      // 2. Sync EventBooking raw data status + journey milestone
      const rawDataSummaryParts = [
        `Primary: ${primaryPath}`,
        backupPath ? `Backup: ${backupPath}` : null,
        sizeGb !== null ? `${sizeGb} GB` : null,
        cleanNotes ? cleanNotes : null,
      ].filter(Boolean);

      await tx.eventBooking.update({
        where: { id: booking.id },
        data: {
          rawDataStatus: 'VERIFIED',
          rawDataBackedUpAt: new Date(),
          rawDataNotes: rawDataSummaryParts.join(' | '),
          ...(booking.journeyStatus === 'BOOKED' || booking.journeyStatus === 'SHOOT_COMPLETED'
            ? { journeyStatus: 'SELECTION_PENDING' }
            : {}),
        },
      });

      // 3. Unlock ALL assigned crew (both StaffAssignment and mirrored EventAssignment)
      const targetSubEvents = validated.subEventId
        ? booking.subEvents.filter((se) => se.id === validated.subEventId)
        : booking.subEvents;

      const matchedEventAssignmentIds = new Set<string>();
      let unlockedCount = 0;
      let vouchersPosted = 0;

      for (const se of targetSubEvents) {
        for (const sa of se.staffAssignments) {
          const matchingEv = booking.assignments.find((ea) => {
            const sameRole = ea.role === sa.role;
            if (!sameRole) return false;
            if (sa.freelancerId && ea.freelancerId === sa.freelancerId) return true;
            if (sa.userId && ea.userId === sa.userId) return true;
            return false;
          });

          if (matchingEv) {
            matchedEventAssignmentIds.add(matchingEv.id);
          }

          if (sa.payoutStatus === PayoutStatus.PAID) {
            continue;
          }

          const payoutNum = Number(sa.payoutAmount ?? 0);
          let resolvedVoucherId = sa.voucherId || null;

          if (!resolvedVoucherId && payoutNum > 0) {
            try {
              const accRes = await AccountingSyncService.syncFreelancerPayoutToAccounts({
                assignmentId: sa.id,
                assignmentType: 'STAFF',
                tenantId,
                userId: currentUserId,
                payoutAmount: payoutNum,
                tx,
              });
              if (accRes?.voucher?.id) {
                resolvedVoucherId = accRes.voucher.id;
                if (!accRes.alreadySynced) {
                  vouchersPosted += 1;
                }
              }
            } catch (accErr: any) {
              console.warn('[BOOKING_RAW_ACC_SYNC_NOTICE]', accErr?.message);
            }
          }

          await tx.staffAssignment.update({
            where: { id: sa.id },
            data: {
              payoutStatus: PayoutStatus.ELIGIBLE_FOR_PAYMENT,
              ...(resolvedVoucherId && !sa.voucherId ? { voucherId: resolvedVoucherId } : {}),
            },
          });

          if (matchingEv && matchingEv.payoutStatus !== PayoutStatus.PAID) {
            await tx.eventAssignment.update({
              where: { id: matchingEv.id },
              data: {
                payoutStatus: PayoutStatus.ELIGIBLE_FOR_PAYMENT,
              },
            });
          }

          unlockedCount += 1;
        }
      }

      // Handle any standalone EventAssignment rows without StaffAssignment mirror
      if (!validated.subEventId) {
        for (const ea of booking.assignments) {
          if (matchedEventAssignmentIds.has(ea.id) || ea.payoutStatus === PayoutStatus.PAID) {
            continue;
          }

          const payoutNum = Number(ea.agreedPayment ?? 0);
          let resolvedVoucherId = ea.voucherId || null;

          if (!resolvedVoucherId && payoutNum > 0) {
            try {
              const accRes = await AccountingSyncService.syncFreelancerPayoutToAccounts({
                assignmentId: ea.id,
                assignmentType: 'EVENT',
                tenantId,
                userId: currentUserId,
                payoutAmount: payoutNum,
                tx,
              });
              if (accRes?.voucher?.id) {
                resolvedVoucherId = accRes.voucher.id;
                if (!accRes.alreadySynced) {
                  vouchersPosted += 1;
                }
              }
            } catch (accErr: any) {
              console.warn('[BOOKING_RAW_STANDALONE_ACC_NOTICE]', accErr?.message);
            }
          }

          await tx.eventAssignment.update({
            where: { id: ea.id },
            data: {
              payoutStatus: PayoutStatus.ELIGIBLE_FOR_PAYMENT,
              ...(resolvedVoucherId ? { voucherId: resolvedVoucherId } : {}),
            },
          });

          unlockedCount += 1;
        }
      }

      await tx.activityTimeline.create({
        data: {
          tenantId,
          entityType: 'BOOKING',
          entityId: booking.id,
          action: 'RAW_DATA_VERIFIED_AND_PAYOUTS_UNLOCKED',
          notes: `Raw media verified (${rawDataSummaryParts.join(' | ')}). Unlocked ${unlockedCount} crew assignment(s); posted ${vouchersPosted} accrual voucher(s).`,
          createdById: currentUserId,
        },
      });

      return { job, unlockedCount, vouchersPosted };
    });

    revalidatePath(`/operations/bookings/${validated.bookingId}`);
    revalidatePath('/operations/bookings');
    revalidatePath('/operations/data-ingestion');
    revalidatePath('/operations/dispatch');
    revalidatePath('/operations');
    revalidatePath('/finance/payouts');
    revalidatePath('/finance/vouchers');
    revalidatePath('/portal');
    revalidatePath('/dashboard');

    return {
      success: true,
      message: `Raw backup verified! ${result.unlockedCount} crew assignment(s) unlocked for payout (${result.vouchersPosted} new accrual voucher(s) posted).`,
      data: serializePrisma(result),
    };
  } catch (error: any) {
    console.error('[RECORD_BOOKING_RAW_BACKUP_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to verify raw backup and unlock crew payouts.',
    };
  }
}

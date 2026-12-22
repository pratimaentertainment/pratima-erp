'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDate } from '@/lib/date';
import { formatMoney } from '@/lib/currency';
import {
  Calendar,
  Clock,
  MapPin,
  User,
  Users,
  Camera,
  Film,
  Boxes,
  Plus,
  Trash2,
  Printer,
  Copy,
  Share2,
  MessageCircle,
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  FileText,
  BadgeAlert,
  Loader2,
  Receipt,
  Phone,
  Mail,
  Send,
  Car,
  Truck,
  Database,
  HardDrive,
  Wand2,
  Image as ImageIcon,
  CheckSquare,
  PackageCheck,
  TrendingUp,
  Coins,
  Check,
  Play,
  CreditCard,
  UserPlus,
  FolderUp,
  Settings,
  Cloud,
  LayoutDashboard,
  KeyRound,
  ListChecks,
  AlertTriangle,
  BookOpen,
  Link2,
  ArrowRight,
  Landmark,
  Pencil,
} from 'lucide-react';
import { RecordBookingPaymentModal } from '@/features/operations/components/RecordBookingPaymentModal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import {
  assignGearToSubEvent,
  removeGearFromSubEvent,
  markSubEventShootCompletedAction,
  updateBookingMilestoneAction,
  resetBookingCustomerPortalPinAction,
  updateBookingWorkflowTaskAction,
  initializeBookingWorkflowTasksAction,
} from '@/actions/dispatch.actions';
import {
  assignCrewToSubEventAction,
  unassignCrewFromSubEventAction,
  createProjectFreelancerAction,
  updateProjectFreelancerAction,
  generateAndDispatchCallSheetAction,
  updateSubEventVenueScheduleAction,
} from '@/actions/shoot-logistics.actions';
import {
  buildGoogleMapsUrl,
  formatTimeDisplay,
  hasCallSheetDetailsChanged,
  hasExplicitMapPin,
  normalizeTo24HourTime,
  sanitizeHttpsUrl,
} from '@/lib/utils/sub-event-schedule';
import { recordBookingRawBackupAndUnlockPayoutsAction } from '@/actions/data-ingestion.actions';
import { createSelectionBoardAction } from '@/actions/selection.actions';
import { ByosFolderUploader } from '@/components/gallery/byos-folder-uploader';
import {
  hasPaymentDetails,
  buildPaymentShareWhatsAppText,
} from '@/lib/validations/payment-details.schema';
import {
  assignVehicleToSubEventAction,
  removeVehicleFromSubEventAction,
} from '@/actions/vehicle.actions';
import { createSubEventAction } from '@/actions/event.actions';
import { redeemAiEventCreditAction } from '@/actions/event-ai.actions';
import { RazorpayCheckoutButton } from '@/components/billing/razorpay-checkout-button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { BookingVoucherDocument, type BookingVoucherData } from '@/features/bookings/components/BookingVoucherDocument';
import { JourneyTracker } from '@/components/portal/journey-tracker';

export interface AvailableCrewMember {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  designation: string | null;
  employmentType: string | null;
}

export interface AvailableFreelancerItem {
  id: string;
  name: string;
  phone: string;
  whatsapp?: string | null;
  specialty: string;
  defaultDayRate?: number | string | null;
  panNumber?: string | null;
  bankAccountNumber?: string | null;
  bankIfsc?: string | null;
  bankName?: string | null;
  accountHolderName?: string | null;
  upiId?: string | null;
  canViewBankDetails?: boolean;
  hasBankDetails?: boolean;
  maskedBankSummary?: string | null;
}

export interface AvailableEquipmentItem {
  id: string;
  name: string;
  category: string;
  brand: string | null;
  modelNumber: string | null;
  serialNumber: string | null;
  assetTag: string | null;
  status: string;
}

export interface AvailableVehicleItem {
  id: string;
  plateNumber: string;
  makeModel: string;
  type?: string | null;
  capacity?: number | null;
  driverName?: string | null;
  driverPhone?: string | null;
  status: string;
  branch?: { id: string; name: string; code?: string | null } | null;
}

export interface BookingCommandCenterClientProps {
  initialData: {
    booking: any;
    availableCrew: AvailableCrewMember[];
    availableEditors?: AvailableCrewMember[];
    availableFreelancers?: AvailableFreelancerItem[];
    canViewBankDetails?: boolean;
    availableGear: AvailableEquipmentItem[];
    availableVehicles?: AvailableVehicleItem[];
    payments?: any[];
    workflowTasks?: any[];
    albumProject?: any | null;
    tenantSlug?: string | null;
    byosConfig?: {
      isConfigured: boolean;
      provider: string | null;
    };
    financialSummary?: {
      billedRevenue: number;
      collectedRevenue: number;
      pendingDue: number;
      crewLiability: number;
      directExpenses: number;
      totalCosts: number;
      netProfit: number;
      marginPercent: number;
      vouchers: any[];
    };
  };
}

const CREW_ROLES = [
  { value: 'LEAD_PHOTOGRAPHER', label: 'Lead Photographer' },
  { value: 'CANDID_PHOTOGRAPHER', label: 'Candid Photographer' },
  { value: 'TRADITIONAL_PHOTOGRAPHER', label: 'Traditional Photographer' },
  { value: 'CINEMATOGRAPHER', label: 'Cinematographer (DOP)' },
  { value: 'DRONE_PILOT', label: 'Drone Pilot' },
  { value: 'ASSISTANT', label: 'Lighting / Production Assistant' },
  { value: 'CREW_LEAD', label: 'On-Site Crew Director' },
];

const WORKFLOW_TASK_STATUSES = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'TODO', label: 'To Do' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'REVIEW', label: 'Internal Review' },
  { value: 'CLIENT_REVIEW', label: 'Client Review' },
  { value: 'CHANGES_REQUESTED', label: 'Changes Requested' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'COMPLETED', label: 'Completed' },
];

export function BookingCommandCenterClient({ initialData }: BookingCommandCenterClientProps) {
  const router = useRouter();
  const {
    booking,
    availableCrew,
    availableEditors = availableCrew,
    availableFreelancers = [],
    availableGear,
    availableVehicles = [],
    payments = [],
    workflowTasks = [],
    albumProject = null,
    tenantSlug = null,
    byosConfig = { isConfigured: false, provider: null },
    financialSummary,
  } = initialData;

  const subEvents = booking.subEvents || [];
  const [activeTab, setActiveTab] = React.useState<string>('overview');
  const [selectedSubEventId, setSelectedSubEventId] = React.useState<string>(
    subEvents.length > 0 ? subEvents[0].id : ''
  );
  const [isUpdatingMilestone, setIsUpdatingMilestone] = React.useState<boolean>(false);
  const [rawDataNotesInput, setRawDataNotesInput] = React.useState<string>(booking.rawDataNotes || '');
  const latestIngestionJob = booking.dataIngestionJobs?.[0] || null;
  const [primaryStoragePath, setPrimaryStoragePath] = React.useState<string>(
    latestIngestionJob?.primaryStoragePath || booking.rawDataNotes || ''
  );
  const [backupStoragePath, setBackupStoragePath] = React.useState<string>(
    latestIngestionJob?.backupStoragePath || ''
  );
  const [totalSizeGb, setTotalSizeGb] = React.useState<string>(
    latestIngestionJob?.totalSizeGb !== undefined && latestIngestionJob?.totalSizeGb !== null
      ? String(latestIngestionJob.totalSizeGb)
      : ''
  );
  const [isVerifyingRawBackup, setIsVerifyingRawBackup] = React.useState<boolean>(false);
  const [approvalNotesInput, setApprovalNotesInput] = React.useState<string>(booking.approvalNotes || '');
  const [handoverMedium, setHandoverMedium] = React.useState<string>('Master Pen Drive (64GB) + Cloud Drive');
  const [handoverNotes, setHandoverNotes] = React.useState<string>(booking.deliverableNotes || '');
  const [isCreatingBoard, setIsCreatingBoard] = React.useState<boolean>(false);

  // Portal PIN Reset + Editing Task Controls + Delivery Confirmation Modal State
  const [isResettingPin, setIsResettingPin] = React.useState<boolean>(false);
  const [generatedPortalCreds, setGeneratedPortalCreds] = React.useState<{
    plainPin: string;
    portalAccessCode: string;
    tenantSlug: string | null;
    phone: string | null;
    whatsapp: string | null;
  } | null>(null);
  const [updatingTaskId, setUpdatingTaskId] = React.useState<string | null>(null);
  const [isInitializingTasks, setIsInitializingTasks] = React.useState<boolean>(false);
  const [showDeliveryBalanceConfirm, setShowDeliveryBalanceConfirm] = React.useState<boolean>(false);

  // Active SubEvent for workbench
  const activeSubEvent = subEvents.find((s: any) => s.id === selectedSubEventId) || subEvents[0] || null;

  // Crew Assignment Form State per subEvent (In-House Staff + Project Freelancers)
  const [crewMemberType, setCrewMemberType] = React.useState<'IN_HOUSE' | 'FREELANCE'>('IN_HOUSE');
  const [selectedCrewId, setSelectedCrewId] = React.useState<string>('');
  const [selectedFreelancerId, setSelectedFreelancerId] = React.useState<string>('');
  const [addedFreelancers, setAddedFreelancers] = React.useState<AvailableFreelancerItem[]>([]);
  const mergedFreelancers = React.useMemo(() => {
    const map = new Map<string, AvailableFreelancerItem>();
    for (const f of addedFreelancers) map.set(f.id, f);
    for (const f of availableFreelancers) map.set(f.id, f);
    return Array.from(map.values());
  }, [addedFreelancers, availableFreelancers]);

  const [selectedRole, setSelectedRole] = React.useState<string>('LEAD_PHOTOGRAPHER');
  const [payoutAmount, setPayoutAmount] = React.useState<string>('');
  const [crewNotes, setCrewNotes] = React.useState<string>('');
  const [expectedGearList, setExpectedGearList] = React.useState<string>('');
  const [isAssigningCrew, setIsAssigningCrew] = React.useState<boolean>(false);
  const [deletingCrewId, setDeletingCrewId] = React.useState<string | null>(null);
  const [isDispatchingCallSheet, setIsDispatchingCallSheet] = React.useState<boolean>(false);

  // Inline + Add / Edit Project Freelancer Modal State
  const [showAddFreelancerModal, setShowAddFreelancerModal] = React.useState<boolean>(false);
  const [editingFreelancerId, setEditingFreelancerId] = React.useState<string | null>(null);
  const [newFreeName, setNewFreeName] = React.useState<string>('');
  const [newFreePhone, setNewFreePhone] = React.useState<string>('');
  const [newFreeWhatsapp, setNewFreeWhatsapp] = React.useState<string>('');
  const [newFreeSpecialty, setNewFreeSpecialty] = React.useState<string>('Candid Photographer');
  const [newFreeDayRate, setNewFreeDayRate] = React.useState<string>('');
  const [newFreePan, setNewFreePan] = React.useState<string>('');
  const [showFreelancerBankFields, setShowFreelancerBankFields] = React.useState<boolean>(false);
  const [newFreeAccHolder, setNewFreeAccHolder] = React.useState<string>('');
  const [newFreeBankName, setNewFreeBankName] = React.useState<string>('');
  const [newFreeAccNum, setNewFreeAccNum] = React.useState<string>('');
  const [newFreeIfsc, setNewFreeIfsc] = React.useState<string>('');
  const [newFreeUpi, setNewFreeUpi] = React.useState<string>('');
  const [isCreatingFreelancer, setIsCreatingFreelancer] = React.useState<boolean>(false);

  // Gear Allocation Form State per subEvent
  const [selectedGearId, setSelectedGearId] = React.useState<string>('');
  const [gearNotes, setGearNotes] = React.useState<string>('');
  const [isAllocatingGear, setIsAllocatingGear] = React.useState<boolean>(false);
  const [deletingGearId, setDeletingGearId] = React.useState<string | null>(null);

  // Vehicle Allocation Form State per subEvent
  const [selectedVehicleId, setSelectedVehicleId] = React.useState<string>('');
  const [vehicleDriverName, setVehicleDriverName] = React.useState<string>('');
  const [vehicleDriverPhone, setVehicleDriverPhone] = React.useState<string>('');
  const [vehicleNotes, setVehicleNotes] = React.useState<string>('');
  const [isAllocatingVehicle, setIsAllocatingVehicle] = React.useState<boolean>(false);
  const [deletingVehicleBookingId, setDeletingVehicleBookingId] = React.useState<string | null>(null);

  // New SubEvent Creation State
  const [showAddSubEvent, setShowAddSubEvent] = React.useState(false);
  const [newSubEventName, setNewSubEventName] = React.useState('');
  const [newSubEventDate, setNewSubEventDate] = React.useState(
    booking.startDate ? new Date(booking.startDate).toISOString().slice(0, 10) : ''
  );
  const [newSubEventStartTime, setNewSubEventStartTime] = React.useState('10:00');
  const [newSubEventEndTime, setNewSubEventEndTime] = React.useState('14:00');
  const [newSubEventVenue, setNewSubEventVenue] = React.useState(booking.location || '');
  const [isCreatingSubEvent, setIsCreatingSubEvent] = React.useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = React.useState(false);

  // Per-SubEvent Venue, Maps & Schedule Editor State (Single Source of Truth)
  const [isEditingVenueSchedule, setIsEditingVenueSchedule] = React.useState(false);
  const [editCallTime, setEditCallTime] = React.useState('09:00');
  const [editPackUpTime, setEditPackUpTime] = React.useState('18:00');
  const [editEventStartTime, setEditEventStartTime] = React.useState('');
  const [editVenueName, setEditVenueName] = React.useState('');
  const [editVenueAddress, setEditVenueAddress] = React.useState('');
  const [editGoogleMapsUrl, setEditGoogleMapsUrl] = React.useState('');
  const [editCrewReportingNote, setEditCrewReportingNote] = React.useState('');
  const [showMuhuratField, setShowMuhuratField] = React.useState(false);
  const [showAddressNoteFields, setShowAddressNoteFields] = React.useState(false);
  const [alsoCopyReportingNote, setAlsoCopyReportingNote] = React.useState(true);
  const [isSavingVenueSchedule, setIsSavingVenueSchedule] = React.useState(false);

  const customer = booking.customer || {};
  const customerName =
    customer.name ||
    [customer.firstName, customer.lastName].filter(Boolean).join(' ').trim() ||
    'Client';

  const dateStr = React.useMemo(() => {
    const s = formatDate(booking.startDate, 'dd MMM yyyy');
    const e = booking.endDate ? formatDate(booking.endDate, 'dd MMM yyyy') : null;
    return e && e !== s ? `${s} to ${e}` : s;
  }, [booking.startDate, booking.endDate]);

  // Construct URLs
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const voucherUrl = `${baseUrl}/voucher/${booking.id}`;

  // WhatsApp Pre-filled URL formatting
  const whatsappUrl = React.useMemo(() => {
    let cleanPhone = (customer.phone || '').replace(/\D/g, '');
    if (cleanPhone.length === 10) {
      cleanPhone = `91${cleanPhone}`;
    } else if (cleanPhone.startsWith('0') && cleanPhone.length === 11) {
      cleanPhone = `91${cleanPhone.slice(1)}`;
    }

    const message = `Hello ${customerName}, your shoot schedule for ${dateStr} is confirmed with Pratima Studio! Track your voucher & team here: ${voucherUrl}`;
    const encoded = encodeURIComponent(message);

    return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
  }, [customer.phone, customerName, dateStr, voucherUrl]);

  // Total Crew & Gear Rollup Counts
  const totalAssignedCrew = subEvents.reduce(
    (acc: number, se: any) => acc + (se.staffAssignments?.length || 0),
    0
  );

  const totalAllocatedGear = subEvents.reduce(
    (acc: number, se: any) => acc + (se.shootGearAllocations?.length || 0),
    0
  );

  // Portal PIN Reset + Workflow Task Handlers
  const handleResetPortalPin = async () => {
    setIsResettingPin(true);
    try {
      const res = await resetBookingCustomerPortalPinAction(booking.id);
      if (res.success && res.data) {
        setGeneratedPortalCreds(res.data);
        toast.success('Fresh 6-digit Client Portal PIN generated & saved securely!');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to reset portal PIN.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error resetting portal PIN.');
    } finally {
      setIsResettingPin(false);
    }
  };

  const handleUpdateWorkflowTask = async (
    taskId: string,
    payload: {
      status?: string;
      assignedEditorId?: string | null;
      dueDate?: string | null;
      generateMagicLink?: boolean;
    }
  ) => {
    setUpdatingTaskId(taskId);
    try {
      const res = await updateBookingWorkflowTaskAction({
        bookingId: booking.id,
        taskId,
        ...(payload.status !== undefined ? { status: payload.status as any } : {}),
        ...(payload.assignedEditorId !== undefined
          ? { assignedEditorId: payload.assignedEditorId }
          : {}),
        ...(payload.dueDate !== undefined ? { dueDate: payload.dueDate } : {}),
        ...(payload.generateMagicLink ? { generateMagicLink: true } : {}),
      });

      if (res.success) {
        toast.success(
          payload.generateMagicLink
            ? 'Editor Magic Link ready!'
            : 'Editing task updated!'
        );
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to update editing task.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error updating editing task.');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleInitializeTasks = async () => {
    setIsInitializingTasks(true);
    try {
      const res = await initializeBookingWorkflowTasksAction(booking.id);
      if (res.success) {
        toast.success(res.message || 'Default editing tasks initialized!');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to initialize tasks.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error initializing tasks.');
    } finally {
      setIsInitializingTasks(false);
    }
  };

  // Milestone Handlers
  const handleMarkShootCompleted = async (subEventId: string) => {
    try {
      setIsUpdatingMilestone(true);
      const res = await markSubEventShootCompletedAction(subEventId);
      if (res.success) {
        toast.success('Shoot marked completed for function!');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to update shoot status.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error marking shoot completed.');
    } finally {
      setIsUpdatingMilestone(false);
    }
  };

  const handleUpdateMilestone = async (
    milestone: Parameters<typeof updateBookingMilestoneAction>[0]['milestone'],
    notes?: string,
    medium?: string
  ) => {
    try {
      setIsUpdatingMilestone(true);
      const res = await updateBookingMilestoneAction({
        bookingId: booking.id,
        milestone,
        notes,
        medium,
      });
      if (res.success) {
        toast.success('Milestone updated & synced with Client Portal!');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to update milestone.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error updating milestone.');
    } finally {
      setIsUpdatingMilestone(false);
    }
  };

  // Crew Allocation Handlers (supports both In-House Staff & External Project Freelancers)
  const handleAssignCrew = async (subEventId: string) => {
    const effectiveUserId = crewMemberType === 'IN_HOUSE' ? selectedCrewId : null;
    const effectiveFreelancerId = crewMemberType === 'FREELANCE' ? selectedFreelancerId : null;

    if (!effectiveUserId && !effectiveFreelancerId) {
      toast.error(
        crewMemberType === 'FREELANCE'
          ? 'Please select a project freelancer.'
          : 'Please select an in-house staff member.'
      );
      return;
    }

    setIsAssigningCrew(true);
    try {
      const res = await assignCrewToSubEventAction({
        bookingId: booking.id,
        subEventId,
        userId: effectiveUserId,
        freelancerId: effectiveFreelancerId,
        role: selectedRole,
        payoutAmount: payoutAmount ? parseFloat(payoutAmount) : null,
        notes: crewNotes ? crewNotes.trim() : null,
        expectedGearList: expectedGearList.trim() || null,
      });

      if (res.success) {
        toast.success('Crew member assigned successfully.');
        setSelectedCrewId('');
        setSelectedFreelancerId('');
        setPayoutAmount('');
        setCrewNotes('');
        setExpectedGearList('');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to assign crew.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error assigning crew member.');
    } finally {
      setIsAssigningCrew(false);
    }
  };

  const openAddFreelancerModal = () => {
    setEditingFreelancerId(null);
    setNewFreeName('');
    setNewFreePhone('');
    setNewFreeWhatsapp('');
    setNewFreeSpecialty('Candid Photographer');
    setNewFreeDayRate('');
    setNewFreePan('');
    setNewFreeAccHolder('');
    setNewFreeBankName('');
    setNewFreeAccNum('');
    setNewFreeIfsc('');
    setNewFreeUpi('');
    setShowFreelancerBankFields(false);
    setShowAddFreelancerModal(true);
  };

  const openEditFreelancerModal = (fl: AvailableFreelancerItem) => {
    setEditingFreelancerId(fl.id);
    setNewFreeName(fl.name || '');
    setNewFreePhone(fl.phone || '');
    setNewFreeWhatsapp(fl.whatsapp || '');
    setNewFreeSpecialty(fl.specialty || 'Candid Photographer');
    setNewFreeDayRate(fl.defaultDayRate != null ? String(fl.defaultDayRate) : '');
    setNewFreePan(fl.panNumber || '');
    setNewFreeAccHolder(fl.accountHolderName || '');
    setNewFreeBankName(fl.bankName || '');
    setNewFreeAccNum(fl.bankAccountNumber || '');
    setNewFreeIfsc(fl.bankIfsc || '');
    setNewFreeUpi(fl.upiId || '');
    setShowFreelancerBankFields(
      Boolean(
        initialData.canViewBankDetails !== false &&
          (fl.bankAccountNumber || fl.upiId || fl.bankName || fl.bankIfsc || fl.accountHolderName || fl.panNumber)
      )
    );
    setShowAddFreelancerModal(true);
  };

  const canManageFreelancerBank = initialData.canViewBankDetails !== false;

  const handleCreateProjectFreelancer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFreeName.trim() || !newFreePhone.trim() || !newFreeSpecialty.trim()) {
      toast.error('Freelancer name, mobile number, and specialty are required.');
      return;
    }

    setIsCreatingFreelancer(true);
    try {
      const bankPayload = canManageFreelancerBank
        ? {
            panNumber: newFreePan.trim() ? newFreePan.trim().toUpperCase() : null,
            accountHolderName: newFreeAccHolder.trim() || null,
            bankName: newFreeBankName.trim() || null,
            bankAccountNumber: newFreeAccNum.trim() || null,
            bankIfsc: newFreeIfsc.trim() ? newFreeIfsc.trim().toUpperCase() : null,
            upiId: newFreeUpi.trim() || null,
          }
        : {};

      const payload = {
        name: newFreeName.trim(),
        phone: newFreePhone.trim(),
        whatsapp: newFreeWhatsapp.trim() || newFreePhone.trim(),
        specialty: newFreeSpecialty.trim(),
        defaultDayRate: newFreeDayRate ? Number(newFreeDayRate) : null,
        ...bankPayload,
      };

      const res = editingFreelancerId
        ? await updateProjectFreelancerAction({ id: editingFreelancerId, ...payload })
        : await createProjectFreelancerAction(payload);

      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to save project freelancer.');
        return;
      }

      const saved: AvailableFreelancerItem = res.data;
      toast.success(
        editingFreelancerId
          ? `Project Freelancer "${saved.name}" updated!`
          : `Project Freelancer "${saved.name}" added!`
      );
      setAddedFreelancers((prev) => [saved, ...prev.filter((f) => f.id !== saved.id)]);
      setCrewMemberType('FREELANCE');
      setSelectedFreelancerId(saved.id);
      setSelectedCrewId('');
      if (saved.defaultDayRate && !editingFreelancerId) {
        setPayoutAmount(String(saved.defaultDayRate));
      }
      setShowAddFreelancerModal(false);
      setEditingFreelancerId(null);
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Error saving freelancer.');
    } finally {
      setIsCreatingFreelancer(false);
    }
  };

  const handleRemoveCrew = async (assignmentId: string) => {
    setDeletingCrewId(assignmentId);
    try {
      const res = await unassignCrewFromSubEventAction(assignmentId);
      if (res.success) {
        toast.success(res.message || 'Crew member unassigned.');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to remove assignment.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error removing crew member.');
    } finally {
      setDeletingCrewId(null);
    }
  };

  const handleVerifyRawBackup = async () => {
    if (!primaryStoragePath.trim()) {
      toast.error('Please enter the Primary SSD / NAS or Cloud Drive path.');
      return;
    }

    setIsVerifyingRawBackup(true);
    try {
      const res = await recordBookingRawBackupAndUnlockPayoutsAction({
        bookingId: booking.id,
        primaryStoragePath: primaryStoragePath.trim(),
        backupStoragePath: backupStoragePath.trim() || null,
        totalSizeGb: totalSizeGb ? Number(totalSizeGb) : null,
        notes: rawDataNotesInput.trim() || null,
      });

      if (res.success) {
        toast.success(res.message || 'Raw backup verified and crew payouts unlocked!');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to verify raw backup.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error verifying raw backup.');
    } finally {
      setIsVerifyingRawBackup(false);
    }
  };

  const handleCreateSelectionBoard = async () => {
    if (!booking.customerId) {
      toast.error('Booking must be linked to a customer to create a proofing board.');
      return;
    }
    setIsCreatingBoard(true);
    try {
      const res = await createSelectionBoardAction({
        customerId: booking.customerId,
        eventBookingId: booking.id,
        title: `${booking.title} — Photo Selection`,
        galleryMode: 'SELECTION',
        allowDownloads: false,
        applyWatermark: true,
      });

      if (res.success) {
        toast.success('Client Photo Selection board created!');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to create photo selection board.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error creating photo selection board.');
    } finally {
      setIsCreatingBoard(false);
    }
  };

  // Gear Allocation Handlers
  const handleAssignGear = async (subEventId: string) => {
    if (!selectedGearId) {
      toast.error('Please select an equipment item.');
      return;
    }

    setIsAllocatingGear(true);
    try {
      const res = await assignGearToSubEvent(
        subEventId,
        selectedGearId,
        gearNotes ? gearNotes.trim() : null
      );

      if (res.success) {
        toast.success(res.message || 'Gear allocated successfully.');
        setSelectedGearId('');
        setGearNotes('');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to allocate gear.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error allocating gear.');
    } finally {
      setIsAllocatingGear(false);
    }
  };

  const handleRemoveGear = async (allocationId: string) => {
    setDeletingGearId(allocationId);
    try {
      const res = await removeGearFromSubEvent(allocationId);
      if (res.success) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to deallocate equipment.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deallocating equipment.');
    } finally {
      setDeletingGearId(null);
    }
  };

  // Vehicle Allocation Handlers
  const handleAssignVehicle = async (subEventId: string) => {
    if (!selectedVehicleId) {
      toast.error('Please select a vehicle to dispatch.');
      return;
    }

    setIsAllocatingVehicle(true);
    try {
      const res = await assignVehicleToSubEventAction({
        subEventId,
        vehicleId: selectedVehicleId,
        driverName: vehicleDriverName.trim() || undefined,
        driverPhone: vehicleDriverPhone.trim() || undefined,
        notes: vehicleNotes.trim() || undefined,
      });

      if (res.success) {
        toast.success(res.message || 'Vehicle allocated successfully.');
        setSelectedVehicleId('');
        setVehicleDriverName('');
        setVehicleDriverPhone('');
        setVehicleNotes('');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to dispatch vehicle.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error assigning vehicle.');
    } finally {
      setIsAllocatingVehicle(false);
    }
  };

  const handleRemoveVehicle = async (vehicleBookingId: string) => {
    setDeletingVehicleBookingId(vehicleBookingId);
    try {
      const res = await removeVehicleFromSubEventAction(vehicleBookingId);
      if (res.success) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to deallocate vehicle.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deallocating vehicle.');
    } finally {
      setDeletingVehicleBookingId(null);
    }
  };

  // Create SubEvent Handler
  const handleCreateSubEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubEventName.trim()) {
      toast.error('Function name is required (e.g., Haldi, Sangeet, Wedding).');
      return;
    }

    setIsCreatingSubEvent(true);
    try {
      const res = await createSubEventAction({
        eventBookingId: booking.id,
        name: newSubEventName.trim(),
        eventDate: newSubEventDate,
        startTime: newSubEventStartTime,
        endTime: newSubEventEndTime,
        locationVenue: newSubEventVenue.trim() || undefined,
      });

      if (!res.success) {
        toast.error(res.error || 'Failed to create sub-event.');
        return;
      }

      toast.success(`Created function "${newSubEventName}".`);
      setNewSubEventName('');
      setShowAddSubEvent(false);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || 'Error creating sub-event.');
    } finally {
      setIsCreatingSubEvent(false);
    }
  };

  // Persistent CallSheet Generator + WhatsApp Dispatch
  const handleDispatchCallSheet = async (subEvent: any) => {
    setIsDispatchingCallSheet(true);
    try {
      const baseDate = subEvent.eventDate ? new Date(subEvent.eventDate) : new Date(booking.startDate);
      const normalizedCall = normalizeTo24HourTime(subEvent.startTime);
      if (normalizedCall && /^\d{2}:\d{2}$/.test(normalizedCall)) {
        const [hh, mm] = normalizedCall.split(':').map(Number);
        if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
          baseDate.setHours(hh, mm, 0, 0);
        }
      }

      const reportingVenue =
        (subEvent.locationVenue || booking.location || 'Studio Location').trim() || 'Studio Location';
      const resolvedMapsLink =
        sanitizeHttpsUrl(subEvent.googleMapsUrl) ||
        buildGoogleMapsUrl({
          googleMapsUrl: subEvent.googleMapsUrl,
          venue: subEvent.locationVenue || booking.location,
          address: subEvent.venueAddress,
        });

      const res = await generateAndDispatchCallSheetAction({
        bookingId: booking.id,
        subEventId: subEvent.id,
        callTime: baseDate.toISOString(),
        reportingVenue: reportingVenue.length >= 2 ? reportingVenue : 'Studio Location',
        googleMapsLink: resolvedMapsLink,
        dressCode: 'All Black Professional',
      });

      if (res.success && res.data?.whatsappMessage) {
        const callSheetMessage = res.data.whatsappMessage as string;
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          navigator.clipboard.writeText(callSheetMessage);
        }
        toast.success(
          `Call Sheet saved to booking & copied! (${res.data.dispatchesCount || 0} crew pass(es) logged)`
        );
        window.open(`https://wa.me/?text=${encodeURIComponent(callSheetMessage)}`, '_blank');
        router.refresh();
        return;
      }

      toast.error(res.error || 'Could not save call sheet; opening draft message.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save & dispatch call sheet.');
    } finally {
      setIsDispatchingCallSheet(false);
    }
  };

  const openVenueScheduleEditor = (subEvent: any) => {
    setEditCallTime(normalizeTo24HourTime(subEvent.startTime) || '09:00');
    setEditPackUpTime(normalizeTo24HourTime(subEvent.endTime) || '18:00');
    setEditEventStartTime(normalizeTo24HourTime(subEvent.eventStartTime) || '');
    setEditVenueName(subEvent.locationVenue || '');
    setEditVenueAddress(subEvent.venueAddress || '');
    setEditGoogleMapsUrl(subEvent.googleMapsUrl || '');
    setEditCrewReportingNote(subEvent.crewReportingNote || '');
    setShowMuhuratField(Boolean(subEvent.eventStartTime));
    setShowAddressNoteFields(Boolean(subEvent.venueAddress || subEvent.crewReportingNote));
    setIsEditingVenueSchedule(true);
  };

  const handleSaveVenueSchedule = async (e: React.FormEvent, subEventId: string) => {
    e.preventDefault();
    if (!editCallTime.trim() || !editPackUpTime.trim()) {
      toast.error('Call Time and Pack-up Time are required.');
      return;
    }
    if (editGoogleMapsUrl.trim() && !sanitizeHttpsUrl(editGoogleMapsUrl)) {
      toast.error('Google Maps Link must start with https://');
      return;
    }

    setIsSavingVenueSchedule(true);
    try {
      const res = await updateSubEventVenueScheduleAction({
        subEventId,
        callTime: editCallTime.trim(),
        packUpTime: editPackUpTime.trim(),
        eventStartTime: editEventStartTime.trim() || null,
        venue: editVenueName.trim() || null,
        address: editVenueAddress.trim() || null,
        googleMapsUrl: editGoogleMapsUrl.trim() || null,
        crewReportingNote: editCrewReportingNote.trim() || null,
      });

      if (!res.success) {
        toast.error(res.error || 'Failed to save venue & schedule.');
        return;
      }

      toast.success(res.message || 'Function venue & schedule updated.');
      setIsEditingVenueSchedule(false);
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Error updating venue & schedule.');
    } finally {
      setIsSavingVenueSchedule(false);
    }
  };

  const handleCopyPreviousFunctionVenue = (prevSubEvent: any) => {
    if (!prevSubEvent) return;
    setEditVenueName(prevSubEvent.locationVenue || '');
    setEditVenueAddress(prevSubEvent.venueAddress || '');
    setEditGoogleMapsUrl(prevSubEvent.googleMapsUrl || '');
    if (alsoCopyReportingNote && prevSubEvent.crewReportingNote) {
      setEditCrewReportingNote(prevSubEvent.crewReportingNote);
    }
    if (prevSubEvent.venueAddress || (alsoCopyReportingNote && prevSubEvent.crewReportingNote)) {
      setShowAddressNoteFields(true);
    }
    toast.success(`Copied venue from "${prevSubEvent.name}"`);
  };

  const getCallSheetStatusForSubEvent = (subEvent: any) => {
    const matchedCallSheet =
      (booking.callSheets || []).find((cs: any) => cs.subEventId === subEvent.id) ||
      (booking.callSheets || []).find((cs: any) => !cs.subEventId);

    if (!matchedCallSheet) {
      return { hasCallSheet: false, detailsChanged: false, matchedCallSheet: null };
    }

    const detailsChanged = hasCallSheetDetailsChanged(subEvent, matchedCallSheet);
    return { hasCallSheet: true, detailsChanged, matchedCallSheet };
  };

  const invoice = booking.invoice;
  const isPaid = invoice?.status === 'PAID';
  const totalAmount = Number(booking.totalAmount || invoice?.grandTotal || 0);
  const advanceAmount = Number(booking.advanceAmount || invoice?.paidAmount || 0);
  const balanceDue = Math.max(0, totalAmount - advanceAmount);

  const voucherData: BookingVoucherData = {
    id: booking.id,
    bookingNumber: booking.bookingNumber,
    title: booking.title,
    startDate: booking.startDate,
    endDate: booking.endDate,
    location: booking.location,
    notes: booking.notes,
    status: booking.status,
    journeyStatus: booking.journeyStatus,
    createdAt: booking.createdAt,
    customer: {
      id: customer.id || booking.customerId || '',
      firstName: customer.firstName || 'Client',
      lastName: customer.lastName || '',
      phone: customer.phone,
      email: customer.email,
    },
    assignments: subEvents.flatMap((se: any) =>
      (se.staffAssignments || []).map((sa: any) => ({
        role: sa.role,
        user: {
          name: sa.user?.name || sa.freelancer?.name || 'Staff Member',
          phone: sa.user?.phone || sa.freelancer?.phone || null,
        },
      }))
    ),
    quotation: booking.quotation
      ? {
          id: booking.quotation.id,
          quoteNumber: booking.quotation.quoteNumber || booking.quotation.quotationNumber,
          grandTotal: Number(booking.quotation.grandTotal || booking.quotation.totalAmount || 0),
          totalAmount: Number(booking.quotation.totalAmount || booking.quotation.grandTotal || 0),
        }
      : undefined,
    tenant: booking.tenant,
    invoice: invoice
      ? {
          invoiceNumber: invoice.invoiceNumber,
          grandTotal: Number(invoice.grandTotal),
          status: invoice.status,
        }
      : undefined,
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Top Navigation & Action Header */}
      <div className="bg-card border-b -mx-6 -mt-6 p-6 shadow-2xs">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Link
                href="/operations/bookings"
                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Bookings &amp; Projects</span>
              </Link>
              <span>•</span>
              <span className="font-semibold text-foreground/80">Project Workspace</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                #{booking.bookingNumber}
              </span>
              <h1 className="text-xl sm:text-2xl font-black font-heading text-foreground tracking-tight">
                {booking.title}
              </h1>
              <Badge
                variant="outline"
                className={
                  booking.status === 'CONFIRMED'
                    ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-bold'
                    : 'border-primary/30 text-primary bg-primary/10 font-bold'
                }
              >
                <CalendarCheck className="w-3 h-3 mr-1" />
                {booking.status}
              </Badge>
              {booking.journeyStatus && (
                <Badge variant="secondary" className="text-[10px] font-semibold">
                  {booking.journeyStatus.replace(/_/g, ' ')}
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <User className="w-3.5 h-3.5 text-primary" />
                {customerName} {customer.phone ? `(${customer.phone})` : ''}
              </span>
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                {dateStr}
              </span>
              {booking.location && (
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                  {booking.location}
                </span>
              )}
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <Button
              variant="default"
              size="sm"
              onClick={() => setIsPaymentModalOpen(true)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 px-3.5 rounded-lg shadow-2xs transition-colors gap-1.5"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>+ Record Payment</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  navigator.clipboard.writeText(voucherUrl);
                  toast.success('Public voucher link copied to clipboard!');
                }
              }}
              className="text-xs h-9 gap-1.5"
            >
              <Copy className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Copy Link</span>
            </Button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 px-3 rounded-lg shadow-2xs transition-colors"
            >
              <MessageCircle className="w-4 h-4 fill-white" />
              <span>Share Voucher</span>
            </a>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setActiveTab('voucher')}
              className="text-xs h-9 gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Voucher</span>
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto space-y-6">
        {/* Metric Cards Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <Card className="shadow-2xs">
            <CardHeader className="pb-1.5 pt-4 px-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Total Budget
              </span>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="text-xl font-bold font-heading text-foreground">
                ₹{totalAmount.toLocaleString('en-IN')}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {isPaid ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Fully Settled
                  </span>
                ) : (
                  <span>Due: ₹{balanceDue.toLocaleString('en-IN')}</span>
                )}
              </p>
            </CardContent>
          </Card>

          <Card className="shadow-2xs">
            <CardHeader className="pb-1.5 pt-4 px-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Functions / Days
              </span>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="text-xl font-bold font-heading text-foreground">
                {subEvents.length}{' '}
                <span className="text-xs font-normal text-muted-foreground">SubEvents</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">Wedding shoot timeline</p>
            </CardContent>
          </Card>

          <Card className="shadow-2xs">
            <CardHeader className="pb-1.5 pt-4 px-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Crew Allocated
              </span>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="text-xl font-bold font-heading text-primary">
                {totalAssignedCrew}{' '}
                <span className="text-xs font-normal text-muted-foreground">Staff Slots</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">Photographers &amp; cinematographers</p>
            </CardContent>
          </Card>

          <Card className="shadow-2xs">
            <CardHeader className="pb-1.5 pt-4 px-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Gear Reserved
              </span>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="text-xl font-bold font-heading text-emerald-600 dark:text-emerald-400">
                {totalAllocatedGear}{' '}
                <span className="text-xs font-normal text-muted-foreground">Items</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">Cameras, lenses &amp; drones</p>
            </CardContent>
          </Card>
        </div>

        {/* STAGE 5: PROJECT-WISE PROFIT & MARGIN RECONCILIATION CARD */}
        {financialSummary && (
          <Card className="border-indigo-500/30 bg-gradient-to-br from-indigo-500/5 via-card to-card shadow-xs">
            <CardHeader className="pb-3 border-b border-border/50">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div>
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      Project Financial Reconciliation & Net Margin (Stage 5)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Real-time profitability ledger deducting crew liabilities & direct project expenses from invoiced revenue.
                    </CardDescription>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={`text-xs px-2.5 py-1 font-bold ${
                      financialSummary.marginPercent >= 50
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                        : financialSummary.marginPercent >= 20
                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                        : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'
                    }`}
                  >
                    {financialSummary.marginPercent}% Net Margin
                  </Badge>

                  <Button
                    size="sm"
                    onClick={() => setIsPaymentModalOpen(true)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-8 px-3 gap-1.5 shadow-2xs"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Record Payment</span>
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3 rounded-xl bg-background border space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">Billed Revenue</span>
                <span className="text-sm sm:text-base font-bold text-foreground">
                  ₹{financialSummary.billedRevenue.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  Collected: ₹{financialSummary.collectedRevenue.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-background border space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">Pending Due</span>
                <span className={`text-sm sm:text-base font-bold ${financialSummary.pendingDue > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'}`}>
                  ₹{financialSummary.pendingDue.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  {financialSummary.pendingDue === 0 ? 'Fully Collected' : 'Payment Pending'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-background border space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">Crew Liabilities</span>
                <span className="text-sm sm:text-base font-bold text-foreground">
                  ₹{financialSummary.crewLiability.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  Agreed shoot wages
                </span>
              </div>

              <div className="p-3 rounded-xl bg-background border space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">Direct Expenses</span>
                <span className="text-sm sm:text-base font-bold text-foreground">
                  ₹{financialSummary.directExpenses.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  {financialSummary.vouchers?.length || 0} Vouchers
                </span>
              </div>

              <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-1">
                <span className="text-[10px] uppercase font-bold text-emerald-800 dark:text-emerald-300 block">Net Shoot Profit</span>
                <span className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-400">
                  ₹{financialSummary.netProfit.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-emerald-600/80 block">
                  Pre-tax shoot margin
                </span>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 7-Stage Visual Project Progress Stepper */}
        {(() => {
          const hasCrewAllSubEvents =
            subEvents.length > 0 && subEvents.every((se: any) => (se.staffAssignments?.length || 0) > 0);
          const hasCallSheetSaved = (booking.callSheets?.length || 0) > 0;
          const isCrewStageDone = hasCrewAllSubEvents && hasCallSheetSaved;
          const isRawDone =
            booking.rawDataStatus === 'BACKED_UP' || booking.rawDataStatus === 'VERIFIED';
          const selectionsList = booking.clientSelections || [];
          const hasSelectionPhotos = selectionsList.some((s: any) => (s._count?.items || 0) > 0);
          const isSelectionDone =
            selectionsList.some((s: any) => s.status === 'COMPLETED' || s.status === 'LOCKED') ||
            booking.journeyStatus === 'EDITING_IN_PROGRESS' ||
            booking.journeyStatus === 'ALBUM_PRINTING' ||
            booking.journeyStatus === 'DELIVERED';
          const isEditingDone =
            (workflowTasks.length > 0 &&
              workflowTasks.every((t: any) => t.status === 'COMPLETED' || t.status === 'APPROVED')) ||
            booking.postProductionJob?.status === 'REVIEW' ||
            booking.postProductionJob?.status === 'DELIVERED';
          const isApprovalDone =
            Boolean(booking.albumClientApproved && booking.videoClientApproved) ||
            booking.deliverableStatus === 'DELIVERED';
          const isDeliveredDone =
            booking.deliverableStatus === 'DELIVERED' || booking.status === 'COMPLETED';

          const steps = [
            { id: 'overview', num: 1, label: 'Booked', done: booking.status !== 'CANCELLED' },
            { id: 'crew', num: 2, label: 'Crew & Gear', done: isCrewStageDone },
            { id: 'shoot-raw', num: 3, label: 'Raw Backup', done: isRawDone },
            { id: 'selection', num: 4, label: 'Selection', done: isSelectionDone },
            { id: 'post-prod', num: 5, label: 'Editing', done: isEditingDone },
            { id: 'approval', num: 6, label: 'Approvals', done: isApprovalDone },
            { id: 'handover', num: 7, label: 'Delivered', done: isDeliveredDone },
          ];
          const firstIncompleteIdx = steps.findIndex((st) => !st.done);

          return (
            <Card className="p-3 sm:p-4 shadow-2xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {steps.map((step, idx) => {
                  const isCurrent = idx === firstIncompleteIdx;
                  return (
                    <button
                      key={step.label}
                      type="button"
                      onClick={() => setActiveTab(step.id)}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-colors ${
                        step.done
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : isCurrent
                          ? 'bg-primary/10 border-primary/40 text-primary ring-1 ring-primary/20'
                          : 'bg-muted/30 border-border text-muted-foreground hover:bg-muted/60'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                          step.done
                            ? 'bg-emerald-600 text-white'
                            : isCurrent
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted-foreground/20 text-muted-foreground'
                        }`}
                      >
                        {step.done ? <Check className="w-3 h-3" /> : step.num}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold truncate">{step.label}</div>
                        <div className="text-[9px] opacity-80 truncate">
                          {step.done
                            ? 'Done'
                            : step.id === 'selection' && hasSelectionPhotos
                            ? 'Shared'
                            : isCurrent
                            ? 'Next Step'
                            : 'Pending'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>
          );
        })()}

        {/* Dynamic Command Center Overview + 7-Stage Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <div className="border-b pb-2">
            <TabsList className="bg-muted/70 p-1.5 rounded-xl h-auto flex flex-wrap gap-1">
              <TabsTrigger
                value="overview"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-semibold flex items-center gap-1.5"
              >
                <LayoutDashboard className="w-3.5 h-3.5 text-primary" />
                <span>Overview &amp; Checklist</span>
              </TabsTrigger>

              <TabsTrigger
                value="crew"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" />
                <span>1. Crew & Freelancers</span>
              </TabsTrigger>

              <TabsTrigger
                value="gear"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>2. Camera & Gear</span>
              </TabsTrigger>

              <TabsTrigger
                value="shoot-raw"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>3. Shoot & Raw Data</span>
                {booking.rawDataStatus === 'BACKED_UP' && (
                  <span className="text-[9px] bg-emerald-500/20 text-emerald-500 font-bold px-1 rounded">✓</span>
                )}
              </TabsTrigger>

              <TabsTrigger
                value="selection"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>4. Photo Selection</span>
              </TabsTrigger>

              <TabsTrigger
                value="post-prod"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>5. Post-Production</span>
              </TabsTrigger>

              <TabsTrigger
                value="approval"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>6. Client Approvals</span>
                {(booking.albumClientApproved || booking.videoClientApproved) && (
                  <span className="text-[9px] bg-emerald-500/20 text-emerald-500 font-bold px-1 rounded">✓</span>
                )}
              </TabsTrigger>

              <TabsTrigger
                value="handover"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>7. Final Handover</span>
                {booking.deliverableStatus === 'DELIVERED' && (
                  <span className="text-[9px] bg-emerald-500/20 text-emerald-500 font-bold px-1 rounded">✓</span>
                )}
              </TabsTrigger>

              <TabsTrigger
                value="voucher"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5 ml-auto"
              >
                <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                <span>Official Voucher</span>
              </TabsTrigger>
            </TabsList>
          </div>

          {/* TAB 0: OVERVIEW & CHECKLIST (DEFAULT) */}
          <TabsContent value="overview" className="space-y-6 focus-visible:outline-none">
            {(() => {
              const missingCrewSubEvents = subEvents.filter(
                (se: any) => (se.staffAssignments?.length || 0) === 0
              );
              const missingCrew = subEvents.length === 0 || missingCrewSubEvents.length > 0;
              const missingCallSheet = (booking.callSheets?.length || 0) === 0;
              const rawNotBackedUp =
                booking.rawDataStatus === 'PENDING' ||
                (booking.dataIngestionJobs || []).every((j: any) => j.status !== 'VERIFIED');
              const selectionsList = booking.clientSelections || [];
              const selectionNotReady =
                selectionsList.length === 0 ||
                selectionsList.every(
                  (s: any) => s.status === 'DRAFT' || (s._count?.items || 0) === 0
                );
              const hasEditingAttention =
                workflowTasks.length === 0 ||
                workflowTasks.some(
                  (t: any) =>
                    !t.assignedTo ||
                    (t.status !== 'COMPLETED' && t.status !== 'APPROVED')
                );
              const hasBalanceDue = balanceDue > 0;
              const pendingHandover = booking.deliverableStatus !== 'DELIVERED';

              const checklistItems = [
                {
                  key: 'crew',
                  title:
                    subEvents.length === 0
                      ? 'Add function dates & assign shoot crew'
                      : missingCrew
                      ? `Assign crew to ${missingCrewSubEvents.length} remaining function(s)`
                      : `Crew assigned across all ${subEvents.length} function(s)`,
                  subtitle: 'Photographers, cinematographers, and project freelancers',
                  done: !missingCrew,
                  actionLabel: missingCrew ? 'Assign Crew' : 'Review',
                  onAction: () => setActiveTab('crew'),
                },
                {
                  key: 'callsheet',
                  title: missingCallSheet
                    ? 'Save & WhatsApp shoot Call Sheet to crew'
                    : `${booking.callSheets.length} Call Sheet(s) saved & dispatched`,
                  subtitle: 'Reporting time, venue pin, dress code & crew passes',
                  done: !missingCallSheet,
                  actionLabel: missingCallSheet ? 'Send Call Sheet' : 'View',
                  onAction: () => setActiveTab('crew'),
                },
                {
                  key: 'raw',
                  title: rawNotBackedUp
                    ? 'Verify raw media backup & unlock crew payouts'
                    : 'Raw data verified & crew payouts unlocked',
                  subtitle: 'Logs SSD/NAS dump & posts accrual vouchers to Finance',
                  done: !rawNotBackedUp,
                  actionLabel: rawNotBackedUp ? 'Verify Backup' : 'View',
                  onAction: () => setActiveTab('shoot-raw'),
                },
                {
                  key: 'selection',
                  title: selectionNotReady
                    ? 'Upload BYOS proofing photos & share selection board'
                    : 'Photo selection board uploaded & shared with client',
                  subtitle: 'Direct to studio Google Drive / S3 / R2 with PIN protection',
                  done: !selectionNotReady,
                  actionLabel: selectionNotReady ? 'Upload Photos' : 'Open',
                  onAction: () => setActiveTab('selection'),
                },
                {
                  key: 'editing',
                  title:
                    workflowTasks.length === 0
                      ? 'Initialize photo & video editing workflow tasks'
                      : hasEditingAttention
                      ? 'Assign editors / complete pending editing deliverables'
                      : 'All photo & video editing tasks completed',
                  subtitle: 'Track task status, editor assignments & Magic Links',
                  done: !hasEditingAttention,
                  actionLabel: hasEditingAttention ? 'Manage Editing' : 'View',
                  onAction: () => setActiveTab('post-prod'),
                },
                {
                  key: 'payment',
                  title: hasBalanceDue
                    ? `Collect remaining ₹${balanceDue.toLocaleString('en-IN')} balance`
                    : 'Full booking payment settled',
                  subtitle: `Paid ₹${advanceAmount.toLocaleString('en-IN')} of ₹${totalAmount.toLocaleString('en-IN')}`,
                  done: !hasBalanceDue,
                  actionLabel: hasBalanceDue ? 'Record Payment' : 'View Ledger',
                  onAction: () => setIsPaymentModalOpen(true),
                },
                {
                  key: 'handover',
                  title: pendingHandover
                    ? 'Complete final deliverable handover to client'
                    : 'Final deliverables handed over & booking completed',
                  subtitle: 'Marks Deliverables DELIVERED and Project COMPLETED',
                  done: !pendingHandover,
                  actionLabel: pendingHandover ? 'Finalize Handover' : 'View',
                  onAction: () => setActiveTab('handover'),
                },
              ];

              const completedCount = checklistItems.filter((i) => i.done).length;
              const portalPath = tenantSlug ? `/${tenantSlug}/login` : '/login';
              const fullPortalUrl = baseUrl ? `${baseUrl}${portalPath}` : portalPath;
              const effectivePhone =
                generatedPortalCreds?.whatsapp ||
                generatedPortalCreds?.phone ||
                customer.whatsapp ||
                customer.phone ||
                '';
              let cleanPortalPhone = effectivePhone.replace(/\D/g, '');
              if (cleanPortalPhone.length === 10) cleanPortalPhone = `91${cleanPortalPhone}`;

              const credsWaMessage = generatedPortalCreds
                ? encodeURIComponent(
                    `Hello ${customerName},\n\nYour Client Portal credentials for *${booking.title}* (#${booking.bookingNumber}) are ready:\n🔗 Portal Link: ${fullPortalUrl}\n📱 Registered Mobile: ${effectivePhone || 'Your registered phone'}\n🔐 Security PIN: *${generatedPortalCreds.plainPin}*\n🆔 Access Code: ${generatedPortalCreds.portalAccessCode}\n\nTrack your shoot schedule, approve album/video cuts, and shortlist photos here.`
                  )
                : '';

              return (
                <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left: Smart Next Actions Checklist */}
                  <Card className="lg:col-span-7 shadow-2xs">
                    <CardHeader className="pb-3 border-b">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ListChecks className="w-4 h-4 text-primary" />
                          <CardTitle className="text-sm font-bold">Smart &ldquo;Next Actions&rdquo; Checklist</CardTitle>
                        </div>
                        <Badge variant="outline" className="text-[11px] font-semibold">
                          {completedCount} / {checklistItems.length} Done
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        Click any action below to jump straight to that step — zero guesswork across modules.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 space-y-2.5">
                      {checklistItems.map((item) => (
                        <div
                          key={item.key}
                          className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                            item.done
                              ? 'bg-emerald-500/5 border-emerald-500/20'
                              : 'bg-background border-border hover:border-primary/40'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                                item.done
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                              }`}
                            >
                              {item.done ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <ArrowRight className="w-3 h-3" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p
                                className={`text-xs font-semibold ${
                                  item.done ? 'text-muted-foreground line-through' : 'text-foreground'
                                }`}
                              >
                                {item.title}
                              </p>
                              <p className="text-[11px] text-muted-foreground">{item.subtitle}</p>
                            </div>
                          </div>

                          <Button
                            size="sm"
                            variant={item.done ? 'ghost' : 'default'}
                            onClick={item.onAction}
                            className="h-7 text-[11px] px-2.5 shrink-0 gap-1"
                          >
                            <span>{item.actionLabel}</span>
                            <ArrowRight className="w-3 h-3" />
                          </Button>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  {/* Right Column: Client Portal PIN Card + Payment Installments Ledger */}
                  <div className="lg:col-span-5 space-y-6">
                    {/* Customer & Client Portal Access Card */}
                    <Card className="shadow-2xs">
                      <CardHeader className="pb-3 border-b">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <KeyRound className="w-4 h-4 text-primary" />
                            <CardTitle className="text-sm font-bold">Customer &amp; Client Portal Access</CardTitle>
                          </div>
                          <Badge
                            variant="outline"
                            className={
                              customer.hasPortalPin || generatedPortalCreds
                                ? 'text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                : 'text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                            }
                          >
                            {customer.hasPortalPin || generatedPortalCreds ? 'PIN Active' : 'PIN Not Set'}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4 space-y-3">
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="p-2.5 rounded-lg bg-muted/30 border">
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">Client</span>
                            <span className="font-semibold text-foreground truncate block">{customerName}</span>
                            <span className="text-[11px] text-muted-foreground block">
                              {customer.phone || customer.whatsapp || 'No phone'}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-muted/30 border">
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                              Portal Code
                            </span>
                            <span className="font-mono font-bold text-foreground truncate block">
                              {generatedPortalCreds?.portalAccessCode ||
                                customer.portalAccessCode ||
                                `PORTAL-${customer.customerCode || 'CLIENT'}`}
                            </span>
                            <span className="text-[10px] text-muted-foreground truncate block">{portalPath}</span>
                          </div>
                        </div>

                        {generatedPortalCreds && (
                          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                                New 6-Digit PIN (Shown Once):
                              </span>
                              <span className="font-mono text-base font-black tracking-widest text-emerald-700 dark:text-emerald-200">
                                {generatedPortalCreds.plainPin}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                    navigator.clipboard.writeText(
                                      `Portal: ${fullPortalUrl} | Mobile: ${effectivePhone} | PIN: ${generatedPortalCreds.plainPin}`
                                    );
                                    toast.success('Portal login credentials copied!');
                                  }
                                }}
                                className="h-7 text-[11px] gap-1"
                              >
                                <Copy className="w-3 h-3" />
                                <span>Copy Credentials</span>
                              </Button>

                              <a
                                href={
                                  cleanPortalPhone
                                    ? `https://wa.me/${cleanPortalPhone}?text=${credsWaMessage}`
                                    : `https://wa.me/?text=${credsWaMessage}`
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>Send via WhatsApp</span>
                              </a>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            disabled={isResettingPin}
                            onClick={handleResetPortalPin}
                            className="flex-1 text-xs h-8 font-semibold gap-1.5"
                          >
                            {isResettingPin ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <KeyRound className="w-3.5 h-3.5" />
                            )}
                            <span>{isResettingPin ? 'Generating...' : 'Reset & Share Portal PIN'}</span>
                          </Button>

                          {customer.id && (
                            <Link href={`/customers/${customer.id}`}>
                              <Button size="sm" variant="outline" className="h-8 text-xs gap-1">
                                <ExternalLink className="w-3 h-3" />
                                <span>Customer 360</span>
                              </Button>
                            </Link>
                          )}
                        </div>
                      </CardContent>
                    </Card>

                    {/* Payment Installments Summary Card */}
                    <Card className="shadow-2xs">
                      <CardHeader className="pb-3 border-b">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Coins className="w-4 h-4 text-primary" />
                            <CardTitle className="text-sm font-bold">Payment Installments Ledger</CardTitle>
                          </div>
                          <Link
                            href="/finance/invoices"
                            className="text-[11px] text-primary hover:underline flex items-center gap-1"
                          >
                            <span>Invoices</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4 space-y-3">
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="p-2 rounded-lg bg-muted/30 border">
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">Agreed</span>
                            <span className="text-xs font-bold text-foreground">
                              ₹{totalAmount.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                            <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300 block">
                              Paid
                            </span>
                            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              ₹{advanceAmount.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div
                            className={`p-2 rounded-lg border ${
                              balanceDue > 0
                                ? 'bg-amber-500/10 border-amber-500/20'
                                : 'bg-emerald-500/10 border-emerald-500/20'
                            }`}
                          >
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">Due</span>
                            <span
                              className={`text-xs font-bold ${
                                balanceDue > 0
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              ₹{balanceDue.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>

                        {payments.length === 0 ? (
                          <div className="p-3 rounded-lg border border-dashed text-center text-[11px] text-muted-foreground">
                            No installment payments recorded yet.
                          </div>
                        ) : (
                          <div className="space-y-1.5 max-h-48 overflow-y-auto">
                            {payments.map((p: any) => (
                              <div
                                key={p.id}
                                className="p-2.5 rounded-lg border bg-muted/20 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-foreground">
                                      ₹{Number(p.amount || 0).toLocaleString('en-IN')}
                                    </span>
                                    <Badge variant="outline" className="text-[9px] px-1.5 py-0">
                                      {(p.paymentMethod || 'PAYMENT').replace(/_/g, ' ')}
                                    </Badge>
                                  </div>
                                  <div className="text-[10px] text-muted-foreground truncate">
                                    {p.receiptNumber ? `${p.receiptNumber} • ` : ''}
                                    {p.paymentDate ? formatDate(p.paymentDate, 'dd MMM yyyy') : ''}
                                    {p.transactionRef ? ` • Ref: ${p.transactionRef}` : ''}
                                  </div>
                                </div>
                                <Badge
                                  variant="secondary"
                                  className="text-[9px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 shrink-0"
                                >
                                  {p.status || 'SUCCESS'}
                                </Badge>
                              </div>
                            ))}
                          </div>
                        )}

                        <Button
                          size="sm"
                          onClick={() => setIsPaymentModalOpen(true)}
                          className="w-full text-xs h-8 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>Record Balance Payment</span>
                        </Button>

                        {(() => {
                          const studioHasBank = hasPaymentDetails(booking.tenant?.bankDetails);
                          if (!studioHasBank) {
                            return (
                              <Link
                                href="/settings/payments"
                                className="flex items-center justify-center gap-1 text-[11px] font-medium text-primary hover:underline pt-1"
                              >
                                <Settings className="w-3 h-3" />
                                <span>Add Studio Bank &amp; UPI details for client reminders</span>
                              </Link>
                            );
                          }
                          if (balanceDue > 0) {
                            const studioLabel =
                              booking.tenant?.tradeName || booking.tenant?.name || 'Studio';
                            const rawCustomerPhone = (
                              customer.whatsapp ||
                              customer.phone ||
                              ''
                            ).replace(/\D/g, '');
                            const normalizedCustPhone =
                              rawCustomerPhone.length === 10
                                ? `91${rawCustomerPhone}`
                                : rawCustomerPhone;
                            const shareText = encodeURIComponent(
                              buildPaymentShareWhatsAppText({
                                studioName: studioLabel,
                                clientName: customerName,
                                referenceLabel: `${booking.title} (#${booking.bookingNumber})`,
                                amountDue: balanceDue,
                                bankDetails: booking.tenant?.bankDetails,
                              })
                            );
                            return (
                              <a
                                href={
                                  normalizedCustPhone
                                    ? `https://wa.me/${normalizedCustPhone}?text=${shareText}`
                                    : `https://wa.me/?text=${shareText}`
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center gap-1.5 w-full h-8 px-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-xs font-semibold transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>Share Bank / UPI on WhatsApp</span>
                              </a>
                            );
                          }
                          return null;
                        })()}
                      </CardContent>
                    </Card>
                  </div>
                </div>

                {/* Read-Only Functions, Times & Venues Summary Card */}
                {(() => {
                  const functionsMissingDetails = subEvents.filter(
                    (se: any) => !se.locationVenue || !se.startTime
                  );
                  return (
                    <Card className="shadow-2xs">
                      <CardHeader className="pb-3 border-b">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <MapPin className="w-4 h-4 text-primary" />
                            <CardTitle className="text-sm font-bold">
                              Functions, Times &amp; Venues ({subEvents.length})
                            </CardTitle>
                            {functionsMissingDetails.length > 0 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                              >
                                {functionsMissingDetails.length} function(s) need venue or call time
                              </Badge>
                            )}
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setActiveTab('crew')}
                            className="h-7 text-xs gap-1"
                          >
                            <span>Manage in Crew Tab</span>
                            <ArrowRight className="w-3 h-3" />
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4">
                        {subEvents.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No sub-event functions added yet. Switch to Crew &amp; Freelancers to add functions.
                          </p>
                        ) : (
                          <div className="divide-y">
                            {subEvents.map((se: any) => {
                              const mapUrl = buildGoogleMapsUrl({
                                googleMapsUrl: se.googleMapsUrl,
                                venue: se.locationVenue,
                                address: se.venueAddress,
                              });
                              const csStatus = getCallSheetStatusForSubEvent(se);
                              return (
                                <div
                                  key={se.id}
                                  className="py-2.5 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs"
                                >
                                  <div className="space-y-0.5 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-foreground">{se.name}</span>
                                      <span className="text-muted-foreground">
                                        {formatDate(se.eventDate, 'dd MMM yyyy')}
                                      </span>
                                      <Badge variant="secondary" className="font-mono text-[10px]">
                                        {formatTimeDisplay(se.startTime) || se.startTime} –{' '}
                                        {formatTimeDisplay(se.endTime) || se.endTime}
                                      </Badge>
                                      {se.eventStartTime && (
                                        <Badge
                                          variant="outline"
                                          className="text-[10px] bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30"
                                        >
                                          Muhurat: {formatTimeDisplay(se.eventStartTime)}
                                        </Badge>
                                      )}
                                      {csStatus.detailsChanged && (
                                        <Badge
                                          variant="outline"
                                          className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                        >
                                          Details Changed — Resend Call Sheet
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                                      <span className="flex items-center gap-1">
                                        <MapPin className="w-3 h-3 shrink-0" />
                                        {se.locationVenue || se.venueAddress ? (
                                          <span>
                                            {[se.locationVenue, se.venueAddress].filter(Boolean).join(' — ')}
                                          </span>
                                        ) : (
                                          <span className="italic text-amber-600 dark:text-amber-400">
                                            Venue not set yet
                                          </span>
                                        )}
                                      </span>
                                      {mapUrl && (
                                        <a
                                          href={mapUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline"
                                        >
                                          <ExternalLink className="w-3 h-3" />
                                          <span>{hasExplicitMapPin(se.googleMapsUrl) ? 'Open Map' : 'Search Venue'}</span>
                                        </a>
                                      )}
                                    </div>
                                  </div>

                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setSelectedSubEventId(se.id);
                                      setActiveTab('crew');
                                      openVenueScheduleEditor(se);
                                    }}
                                    className="h-7 text-[11px] shrink-0 self-start md:self-center"
                                  >
                                    Edit Venue &amp; Time
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })()}
                </div>
              );
            })()}
          </TabsContent>

          {/* New SubEvent Form Collapse */}
          {showAddSubEvent && (
            <Card className="border-primary/40 bg-card shadow-sm animate-in fade-in-50 duration-200">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  Add SubEvent / Function (e.g. Sangeet, Haldi, Reception)
                </CardTitle>
                <CardDescription className="text-xs">
                  Schedule an additional function under this booking to assign dedicated crew rosters and camera gear.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateSubEvent} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">Function Name *</label>
                    <input
                      type="text"
                      placeholder="e.g. Sangeet"
                      required
                      value={newSubEventName}
                      onChange={(e) => setNewSubEventName(e.target.value)}
                      className="w-full text-xs h-9 px-3 rounded-md border bg-background text-foreground"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">Event Date *</label>
                    <input
                      type="date"
                      required
                      value={newSubEventDate}
                      onChange={(e) => setNewSubEventDate(e.target.value)}
                      className="w-full text-xs h-9 px-3 rounded-md border bg-background text-foreground"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">Call Times *</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="time"
                        value={newSubEventStartTime}
                        onChange={(e) => setNewSubEventStartTime(e.target.value)}
                        className="w-1/2 text-xs h-9 px-2 rounded-md border bg-background text-foreground"
                      />
                      <span className="text-muted-foreground text-xs">-</span>
                      <input
                        type="time"
                        value={newSubEventEndTime}
                        onChange={(e) => setNewSubEventEndTime(e.target.value)}
                        className="w-1/2 text-xs h-9 px-2 rounded-md border bg-background text-foreground"
                      />
                    </div>
                  </div>

                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">Venue Location</label>
                    <input
                      type="text"
                      placeholder="e.g. Grand Ballroom"
                      value={newSubEventVenue}
                      onChange={(e) => setNewSubEventVenue(e.target.value)}
                      className="w-full text-xs h-9 px-3 rounded-md border bg-background text-foreground"
                    />
                  </div>

                  <div className="flex items-end gap-2 sm:col-span-1">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={isCreatingSubEvent}
                      className="w-full text-xs h-9 gap-1 font-semibold"
                    >
                      {isCreatingSubEvent ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>Save Function</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowAddSubEvent(false)}
                      className="text-xs h-9"
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* TAB 1: CREW & FREELANCERS */}
          <TabsContent value="crew" className="space-y-6 focus-visible:outline-none">
            {/* Function Selector Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border bg-card">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground mr-1">Function:</span>
                {subEvents.map((se: any) => (
                  <Button
                    key={se.id}
                    size="sm"
                    variant={selectedSubEventId === se.id ? 'default' : 'outline'}
                    onClick={() => {
                      setSelectedSubEventId(se.id);
                      setIsEditingVenueSchedule(false);
                    }}
                    className="text-xs h-7 px-3 font-medium"
                  >
                    {se.name} ({formatDate(se.eventDate, 'dd MMM')})
                    <span className="ml-1.5 text-[10px] opacity-80">
                      {se.staffAssignments?.length || 0} Crew
                    </span>
                  </Button>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowAddSubEvent(!showAddSubEvent)}
                className="text-xs h-7 gap-1 border-dashed"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Function</span>
              </Button>
            </div>

            {activeSubEvent && (() => {
              const activeIndex = subEvents.findIndex((s: any) => s.id === activeSubEvent.id);
              const previousSubEvent = activeIndex > 0 ? subEvents[activeIndex - 1] : null;
              const csStatus = getCallSheetStatusForSubEvent(activeSubEvent);
              const activeMapsUrl = buildGoogleMapsUrl({
                googleMapsUrl: activeSubEvent.googleMapsUrl,
                venue: activeSubEvent.locationVenue,
                address: activeSubEvent.venueAddress,
              });

              return (
              <div className="space-y-6">
                {/* Function Header Banner */}
                <div className="rounded-xl border bg-card p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold font-heading text-foreground">{activeSubEvent.name}</h2>
                        <Badge variant="outline" className="text-[10px] font-semibold">
                          {activeSubEvent.staffAssignments?.length || 0} Crew Assigned
                        </Badge>
                        {activeSubEvent.eventStartTime && (
                          <Badge
                            variant="outline"
                            className="text-[10px] font-semibold bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30"
                          >
                            Event / Muhurat: {formatTimeDisplay(activeSubEvent.eventStartTime)}
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5 font-medium text-foreground">
                          <Calendar className="w-3.5 h-3.5 text-primary" />
                          {formatDate(activeSubEvent.eventDate, 'EEEE, dd MMMM yyyy')}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                          Call {formatTimeDisplay(activeSubEvent.startTime) || activeSubEvent.startTime} – Pack-up{' '}
                          {formatTimeDisplay(activeSubEvent.endTime) || activeSubEvent.endTime}
                        </span>
                        {(activeSubEvent.locationVenue || activeSubEvent.venueAddress) && (
                          <span className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span>
                              {[activeSubEvent.locationVenue, activeSubEvent.venueAddress]
                                .filter(Boolean)
                                .join(' — ')}
                            </span>
                          </span>
                        )}
                        {activeMapsUrl && (
                          <a
                            href={activeMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{hasExplicitMapPin(activeSubEvent.googleMapsUrl) ? 'Open Map' : 'Search Venue'}</span>
                          </a>
                        )}
                      </div>
                      {activeSubEvent.crewReportingNote && (
                        <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-md px-2.5 py-1 inline-flex items-center gap-1.5 mt-1">
                          <FileText className="w-3 h-3 shrink-0" />
                          <span>
                            <strong>Crew Note (Private):</strong> {activeSubEvent.crewReportingNote}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {csStatus.hasCallSheet && csStatus.detailsChanged && (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30 gap-1"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>Details Changed — Resend Call Sheet</span>
                        </Badge>
                      )}
                      {csStatus.hasCallSheet && !csStatus.detailsChanged && (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Call Sheet Saved</span>
                        </Badge>
                      )}

                      <Button
                        type="button"
                        variant={isEditingVenueSchedule ? 'secondary' : 'outline'}
                        size="sm"
                        onClick={() =>
                          isEditingVenueSchedule
                            ? setIsEditingVenueSchedule(false)
                            : openVenueScheduleEditor(activeSubEvent)
                        }
                        className="text-xs h-8 gap-1.5"
                      >
                        <MapPin className="w-3.5 h-3.5 text-primary" />
                        <span>{isEditingVenueSchedule ? 'Close Venue Editor' : 'Edit Venue & Time'}</span>
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isDispatchingCallSheet}
                        onClick={() => handleDispatchCallSheet(activeSubEvent)}
                        className="text-xs h-8 gap-1.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20 font-semibold"
                      >
                        {isDispatchingCallSheet ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{isDispatchingCallSheet ? 'Saving Call Sheet...' : 'WhatsApp Call Sheet'}</span>
                      </Button>
                    </div>
                  </div>

                  {/* Single Source of Truth: Edit Venue, Google Maps Pin & Timings Form */}
                  {isEditingVenueSchedule && (
                    <form
                      onSubmit={(e) => handleSaveVenueSchedule(e, activeSubEvent.id)}
                      className="pt-4 border-t space-y-4 animate-in fade-in-50 duration-150"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                            Edit Venue, Maps Pin &amp; Schedule — {activeSubEvent.name}
                          </h3>
                          <p className="text-[11px] text-muted-foreground">
                            Changes sync across Client Portal, Shoot Calendar, Customer Overview &amp; Crew Call Sheets.
                          </p>
                        </div>

                        {previousSubEvent && (
                          <div className="flex flex-wrap items-center gap-2">
                            {previousSubEvent.crewReportingNote && (
                              <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={alsoCopyReportingNote}
                                  onChange={(e) => setAlsoCopyReportingNote(e.target.checked)}
                                  className="rounded border-border"
                                />
                                <span>Include Crew Note</span>
                              </label>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleCopyPreviousFunctionVenue(previousSubEvent)}
                              className="h-7 text-[11px] gap-1.5"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Same Venue as Previous Function</span>
                            </Button>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            Call Time (Team Arrival) *
                          </label>
                          <Input
                            type="time"
                            required
                            value={editCallTime}
                            onChange={(e) => setEditCallTime(e.target.value)}
                            className="h-9 text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            Pack-up Time (Shoot End) *
                          </label>
                          <Input
                            type="time"
                            required
                            value={editPackUpTime}
                            onChange={(e) => setEditPackUpTime(e.target.value)}
                            className="h-9 text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            Venue Name
                          </label>
                          <Input
                            type="text"
                            placeholder="e.g. Taj Lands End — Grand Ballroom"
                            value={editVenueName}
                            onChange={(e) => setEditVenueName(e.target.value)}
                            className="h-9 text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            Google Maps Link (https://)
                          </label>
                          <Input
                            type="url"
                            placeholder="https://maps.app.goo.gl/..."
                            value={editGoogleMapsUrl}
                            onChange={(e) => setEditGoogleMapsUrl(e.target.value)}
                            className="h-9 text-xs"
                          />
                        </div>
                      </div>

                      {/* Collapsible Optional Fields: Muhurat Time + Full Address & Private Crew Reporting Note */}
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowMuhuratField((v) => !v)}
                          className="h-7 text-[11px] px-2.5 text-primary"
                        >
                          {showMuhuratField ? '− Hide Muhurat / Event Start Time' : '+ Event Start / Muhurat Time'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowAddressNoteFields((v) => !v)}
                          className="h-7 text-[11px] px-2.5 text-primary"
                        >
                          {showAddressNoteFields
                            ? '− Hide Address & Crew Reporting Note'
                            : '+ Full Address & Crew Reporting Note'}
                        </Button>
                      </div>

                      {showMuhuratField && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-muted/20 p-3 rounded-lg border">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-muted-foreground">
                              Event / Muhurat Time (Optional)
                            </label>
                            <Input
                              type="time"
                              value={editEventStartTime}
                              onChange={(e) => setEditEventStartTime(e.target.value)}
                              className="h-9 text-xs bg-background"
                            />
                          </div>
                          <div className="sm:col-span-1 lg:col-span-3 flex items-center text-[11px] text-muted-foreground">
                            Use when main ceremony/event starts after crew Call Time (shown clearly to clients on Client Portal).
                          </div>
                        </div>
                      )}

                      {showAddressNoteFields && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/20 p-3 rounded-lg border">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-muted-foreground">
                              Full Venue Address (Shared with Client &amp; Crew)
                            </label>
                            <textarea
                              rows={2}
                              placeholder="Street, landmark, city, pincode..."
                              value={editVenueAddress}
                              onChange={(e) => setEditVenueAddress(e.target.value)}
                              className="w-full rounded-md border bg-background px-3 py-2 text-xs text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              Crew Reporting Note (Private — visible on Crew Call Sheets only, hidden from Client Portal)
                            </label>
                            <textarea
                              rows={2}
                              placeholder="e.g. Service Gate 2 entry, power point near stage left, coordinator Rahul 98xxx..."
                              value={editCrewReportingNote}
                              onChange={(e) => setEditCrewReportingNote(e.target.value)}
                              className="w-full rounded-md border border-amber-500/30 bg-background px-3 py-2 text-xs text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setIsEditingVenueSchedule(false)}
                          disabled={isSavingVenueSchedule}
                          className="h-8 text-xs"
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={isSavingVenueSchedule}
                          className="h-8 text-xs font-semibold gap-1.5"
                        >
                          {isSavingVenueSchedule ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Save Venue &amp; Schedule</span>
                        </Button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Crew Roster Card */}
                <Card className="shadow-2xs">
                  <CardHeader className="pb-3 border-b">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-primary" />
                        <CardTitle className="text-sm font-bold">Crew Roster & Freelancer Assignments</CardTitle>
                      </div>
                      <Badge variant="secondary" className="text-[10px]">
                        {activeSubEvent.staffAssignments?.length || 0} Active Crew
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 space-y-4">
                    {(activeSubEvent.staffAssignments || []).length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                        <Users className="w-8 h-8 mx-auto text-muted-foreground/60 mb-2" />
                        <p className="text-xs font-semibold">No crew members assigned yet</p>
                        <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                          Assign in-house photographers, external freelancers, cinematographers, and drone pilots below.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(activeSubEvent.staffAssignments || []).map((assignment: any) => {
                          const isDeleting = deletingCrewId === assignment.id;
                          const person = assignment.freelancer || assignment.user;
                          const magicLink = assignment.magicToken
                            ? `${baseUrl}/portal/crew/${assignment.magicToken}`
                            : null;

                          return (
                            <div
                              key={assignment.id}
                              className="flex items-center justify-between p-3 rounded-lg border bg-muted/20 hover:bg-muted/40 transition-colors gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                                  {person?.name?.slice(0, 2).toUpperCase() || 'ST'}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="text-xs font-bold text-foreground truncate">
                                      {person?.name || 'Crew Member'}
                                    </p>
                                    <Badge variant="outline" className="text-[9px] font-bold px-1.5 py-0 border-primary/30 text-primary">
                                      {assignment.role.replace(/_/g, ' ')}
                                    </Badge>
                                    {assignment.freelancerId ? (
                                      <Badge variant="secondary" className="text-[9px] px-1.5 py-0 bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                        Freelancer
                                      </Badge>
                                    ) : (
                                      <Badge variant="secondary" className="text-[9px] px-1.5 py-0">
                                        In-House
                                      </Badge>
                                    )}
                                    {assignment.payoutStatus === 'PAID' && (
                                      <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                        Paid
                                      </Badge>
                                    )}
                                    {assignment.payoutStatus === 'ELIGIBLE_FOR_PAYMENT' && (
                                      <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                        Payout Unlocked
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                                    {person?.phone && (
                                      <span className="flex items-center gap-1">
                                        <Phone className="w-2.5 h-2.5" />
                                        {person.phone}
                                      </span>
                                    )}
                                    {assignment.payoutAmount && (
                                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                        • Payout: ₹{Number(assignment.payoutAmount).toLocaleString('en-IN')}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {magicLink && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                        navigator.clipboard.writeText(magicLink);
                                        toast.success('Crew magic link copied to clipboard!');
                                      }
                                    }}
                                    className="h-7 px-2 text-[10px] text-primary gap-1"
                                    title="Copy Direct Crew Schedule Link"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>Magic Link</span>
                                  </Button>
                                )}

                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={isDeleting}
                                  onClick={() => handleRemoveCrew(assignment.id)}
                                  className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                >
                                  {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Inline Crew Assignment Form (In-House Staff + Project Freelancers) */}
                    <div className="p-4 border-t bg-muted/10 space-y-3 rounded-b-lg">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                            + Assign Crew Member
                          </p>
                          <div className="inline-flex rounded-md border bg-background p-0.5">
                            <button
                              type="button"
                              onClick={() => setCrewMemberType('IN_HOUSE')}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                                crewMemberType === 'IN_HOUSE'
                                  ? 'bg-primary text-primary-foreground'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              In-House Staff
                            </button>
                            <button
                              type="button"
                              onClick={() => setCrewMemberType('FREELANCE')}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                                crewMemberType === 'FREELANCE'
                                  ? 'bg-amber-600 text-white'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              Project Freelancer
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {crewMemberType === 'FREELANCE' && selectedFreelancerId && (() => {
                            const selectedFl = mergedFreelancers.find((f) => f.id === selectedFreelancerId);
                            if (!selectedFl) return null;
                            return (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => openEditFreelancerModal(selectedFl)}
                                className="h-7 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                                title="Edit freelancer profile & Bank/UPI payout details"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit / Bank &amp; UPI</span>
                              </Button>
                            );
                          })()}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={openAddFreelancerModal}
                            className="h-7 text-[11px] gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>+ Add Project Freelancer</span>
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <div className="sm:col-span-5">
                          {crewMemberType === 'IN_HOUSE' ? (
                            <select
                              value={selectedCrewId}
                              onChange={(e) => setSelectedCrewId(e.target.value)}
                              className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground"
                            >
                              <option value="">Select In-House Staff...</option>
                              {availableCrew.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name} {c.designation ? `(${c.designation})` : ''}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <select
                              value={selectedFreelancerId}
                              onChange={(e) => {
                                const id = e.target.value;
                                setSelectedFreelancerId(id);
                                const found = mergedFreelancers.find((f) => f.id === id);
                                if (found?.defaultDayRate && !payoutAmount) {
                                  setPayoutAmount(String(found.defaultDayRate));
                                }
                              }}
                              className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground"
                            >
                              <option value="">
                                {mergedFreelancers.length === 0
                                  ? 'No freelancers yet — click + Add Project Freelancer'
                                  : 'Select Project Freelancer...'}
                              </option>
                              {mergedFreelancers.map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.name} ({f.specialty}
                                  {f.defaultDayRate ? ` • ₹${Number(f.defaultDayRate).toLocaleString('en-IN')}` : ''})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        <div className="sm:col-span-4">
                          <select
                            value={selectedRole}
                            onChange={(e) => setSelectedRole(e.target.value)}
                            className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground"
                          >
                            {CREW_ROLES.map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <input
                            type="number"
                            min="0"
                            placeholder={crewMemberType === 'FREELANCE' ? 'Agreed Rate (₹)' : 'Payout / Bonus (₹)'}
                            value={payoutAmount}
                            onChange={(e) => setPayoutAmount(e.target.value)}
                            className="w-full text-xs h-9 px-2 rounded-md border bg-background text-foreground"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          value={crewNotes}
                          onChange={(e) => setCrewNotes(e.target.value)}
                          placeholder="Reporting note / instructions (optional)"
                          className="h-8 text-xs"
                        />
                        <Input
                          value={expectedGearList}
                          onChange={(e) => setExpectedGearList(e.target.value)}
                          placeholder="BYOG gear checklist (e.g. Sony A7IV + 24-70mm)"
                          className="h-8 text-xs"
                        />
                      </div>

                      <Button
                        size="sm"
                        disabled={
                          isAssigningCrew ||
                          (crewMemberType === 'IN_HOUSE' ? !selectedCrewId : !selectedFreelancerId)
                        }
                        onClick={() => handleAssignCrew(activeSubEvent.id)}
                        className="w-full text-xs h-8 font-semibold gap-1.5"
                      >
                        {isAssigningCrew ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>
                          Confirm {crewMemberType === 'FREELANCE' ? 'Freelancer' : 'Staff'} Assignment to {activeSubEvent.name}
                        </span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>
              );
            })()}
          </TabsContent>

          {/* TAB 2: CAMERA & GEAR */}
          <TabsContent value="gear" className="space-y-6 focus-visible:outline-none">
            {/* Function Selector Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border bg-card">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground mr-1">Function:</span>
                {subEvents.map((se: any) => (
                  <Button
                    key={se.id}
                    size="sm"
                    variant={selectedSubEventId === se.id ? 'default' : 'outline'}
                    onClick={() => setSelectedSubEventId(se.id)}
                    className="text-xs h-7 px-3 font-medium"
                  >
                    {se.name} ({formatDate(se.eventDate, 'dd MMM')})
                    <span className="ml-1.5 text-[10px] opacity-80">
                      {se.shootGearAllocations?.length || 0} Gear
                    </span>
                  </Button>
                ))}
              </div>
            </div>

            {activeSubEvent && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Gear Card */}
                <Card className="shadow-2xs">
                  <CardHeader className="pb-3 border-b">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Camera className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <CardTitle className="text-sm font-bold">Equipment & Camera Gear</CardTitle>
                      </div>
                      <Badge variant="secondary" className="text-[10px]">
                        {activeSubEvent.shootGearAllocations?.length || 0} Reserved
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 space-y-4">
                    {(activeSubEvent.shootGearAllocations || []).length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                        <Camera className="w-8 h-8 mx-auto text-muted-foreground/60 mb-2" />
                        <p className="text-xs font-semibold">No equipment reserved yet</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(activeSubEvent.shootGearAllocations || []).map((alloc: any) => {
                          const eq = alloc.equipment;
                          return (
                            <div key={alloc.id} className="flex items-center justify-between p-3 rounded-lg border bg-muted/20 gap-3">
                              <div className="flex items-center gap-3">
                                <Boxes className="w-4 h-4 text-emerald-600" />
                                <div>
                                  <p className="text-xs font-bold text-foreground">{eq?.name || 'Equipment'}</p>
                                  <p className="text-[10px] text-muted-foreground">{eq?.category} • {eq?.brand || 'Brand'}</p>
                                </div>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRemoveGear(alloc.id)}
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Inline Gear Allocation Form */}
                    <div className="p-3 border-t bg-muted/10 space-y-2">
                      <select
                        value={selectedGearId}
                        onChange={(e) => setSelectedGearId(e.target.value)}
                        className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground"
                      >
                        <option value="">Select Equipment Item...</option>
                        {availableGear.map((g) => (
                          <option key={g.id} value={g.id}>
                            [{g.category}] {g.name} ({g.brand || 'No Brand'})
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        disabled={isAllocatingGear || !selectedGearId}
                        onClick={() => handleAssignGear(activeSubEvent.id)}
                        className="w-full text-xs h-8 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        {isAllocatingGear ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5 mr-1" />}
                        Reserve Gear for {activeSubEvent.name}
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {/* Vehicle Card */}
                <Card className="shadow-2xs">
                  <CardHeader className="pb-3 border-b">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Car className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <CardTitle className="text-sm font-bold">Vehicle Fleet & Transport</CardTitle>
                      </div>
                      <Badge variant="secondary" className="text-[10px]">
                        {activeSubEvent.vehicleBookings?.length || 0} Dispatched
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 space-y-4">
                    {(activeSubEvent.vehicleBookings || []).map((vb: any) => (
                      <div key={vb.id} className="flex items-center justify-between p-3 rounded-lg border bg-muted/20 gap-3">
                        <div>
                          <p className="text-xs font-bold text-foreground">{vb.vehicle?.plateNumber} ({vb.vehicle?.makeModel})</p>
                          <p className="text-[10px] text-muted-foreground">Driver: {vb.driverName || 'Studio Driver'}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveVehicle(vb.id)}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ))}

                    <div className="p-3 border-t bg-muted/10 space-y-2">
                      <select
                        value={selectedVehicleId}
                        onChange={(e) => setSelectedVehicleId(e.target.value)}
                        className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground"
                      >
                        <option value="">Select Studio Vehicle...</option>
                        {availableVehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.plateNumber} - {v.makeModel}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        disabled={isAllocatingVehicle || !selectedVehicleId}
                        onClick={() => handleAssignVehicle(activeSubEvent.id)}
                        className="w-full text-xs h-8 font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                      >
                        {isAllocatingVehicle ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5 mr-1" />}
                        Dispatch Vehicle to {activeSubEvent.name}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>

          {/* TAB 3: SHOOT & RAW DATA BACKUP */}
          <TabsContent value="shoot-raw" className="space-y-6 focus-visible:outline-none">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Card 1: Shoot Wrap Verification */}
              <Card className="shadow-xs">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Camera className="w-4 h-4 text-primary" />
                      <CardTitle className="text-sm font-bold">1. Shoot Wrap Verification</CardTitle>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {subEvents.filter((s: any) => s.shootStatus === 'COMPLETED').length} / {subEvents.length} Wrapped
                    </Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Mark each wedding shoot day/function wrapped on-site.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  {subEvents.map((se: any) => (
                    <div key={se.id} className="p-3 rounded-lg border bg-background flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-xs text-foreground flex items-center gap-2">
                          {se.name}
                          {se.shootStatus === 'COMPLETED' ? (
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-[10px]">
                              ✓ Wrapped {se.completedAt ? formatDate(se.completedAt, 'hh:mm a') : ''}
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="text-[10px]">Scheduled</Badge>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          {formatDate(se.eventDate, 'dd MMM yyyy')} • {se.startTime} - {se.endTime} • {se.locationVenue || 'Studio Location'}
                        </div>
                      </div>

                      {se.shootStatus !== 'COMPLETED' && (
                        <Button
                          size="sm"
                          disabled={isUpdatingMilestone}
                          onClick={() => handleMarkShootCompleted(se.id)}
                          className="text-xs h-7 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          <Check className="w-3 h-3 mr-1" />
                          Mark Completed
                        </Button>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Card 2: Overall Raw Data Backup, Verification & Payout Unlock */}
              <Card className="shadow-xs">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-primary" />
                      <CardTitle className="text-sm font-bold">2. Raw Media Verification & Payout Unlock</CardTitle>
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        booking.rawDataStatus === 'BACKED_UP' || booking.rawDataStatus === 'VERIFIED'
                          ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs'
                          : 'bg-amber-500/10 text-amber-600 border-amber-500/30 text-xs'
                      }
                    >
                      {booking.rawDataStatus === 'VERIFIED'
                        ? '✓ Verified & Payouts Unlocked'
                        : booking.rawDataStatus === 'BACKED_UP'
                        ? '✓ Backed Up'
                        : booking.rawDataStatus}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Confirm SSD / NAS & cloud dump to advance the Client Portal and unlock assigned crew payouts for Finance.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-4 space-y-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Primary SSD / NAS Storage Path *</Label>
                    <Input
                      value={primaryStoragePath}
                      onChange={(e) => setPrimaryStoragePath(e.target.value)}
                      placeholder="e.g. NAS_02/Weddings/2026/Patel_Wedding/RAW"
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2 space-y-1.5">
                      <Label className="text-xs font-semibold">Secondary / Cloud Backup Path</Label>
                      <Input
                        value={backupStoragePath}
                        onChange={(e) => setBackupStoragePath(e.target.value)}
                        placeholder="e.g. LaCie 4TB #04 + Google Drive"
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Total Size (GB)</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.1"
                        value={totalSizeGb}
                        onChange={(e) => setTotalSizeGb(e.target.value)}
                        placeholder="e.g. 240"
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Card & Offload Notes (Optional)</Label>
                    <Input
                      value={rawDataNotesInput}
                      onChange={(e) => setRawDataNotesInput(e.target.value)}
                      placeholder="e.g. 4x CFexpress + 2x SD cards dumped & checksum verified"
                      className="h-9 text-xs"
                    />
                  </div>

                  {booking.rawDataBackedUpAt && (
                    <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300">
                      Verified on: {formatDate(booking.rawDataBackedUpAt, 'dd MMM yyyy, hh:mm a')}
                      {booking.rawDataNotes && <div className="text-[11px] mt-0.5 font-mono">{booking.rawDataNotes}</div>}
                    </div>
                  )}

                  {booking.dataIngestionJobs && booking.dataIngestionJobs.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Recent Ingestion Records
                      </p>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {booking.dataIngestionJobs.map((job: any) => (
                          <div
                            key={job.id}
                            className="p-2 rounded-md border bg-muted/20 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="font-mono truncate text-foreground">
                                {job.primaryStoragePath || 'Recorded Raw Dump'}
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                {job.totalSizeGb ? `${job.totalSizeGb} GB • ` : ''}
                                {job.receivedBy?.name ? `Verified by ${job.receivedBy.name}` : 'Ingestion Desk'}
                              </div>
                            </div>
                            <Badge
                              variant="outline"
                              className={
                                job.status === 'VERIFIED'
                                  ? 'text-[9px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                  : 'text-[9px]'
                              }
                            >
                              {job.status}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <Button
                    size="sm"
                    disabled={isVerifyingRawBackup || !primaryStoragePath.trim()}
                    onClick={handleVerifyRawBackup}
                    className="w-full text-xs h-9 font-semibold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                  >
                    {isVerifyingRawBackup ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isVerifyingRawBackup
                        ? 'Verifying Backup & Unlocking Payouts...'
                        : 'Verify Backup & Unlock Crew Payouts'}
                    </span>
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 4: PHOTO SELECTION */}
          <TabsContent value="selection" className="space-y-6 focus-visible:outline-none">
            <Card className="shadow-xs">
              <CardHeader className="pb-3 border-b">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-primary" />
                    <CardTitle className="text-sm font-bold">Client Photo Selection & BYOS Upload (Stage 4.4)</CardTitle>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {byosConfig.isConfigured ? (
                      <Badge
                        variant="outline"
                        className="text-[11px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1"
                      >
                        <Cloud className="w-3 h-3" />
                        <span>BYOS: {byosConfig.provider?.replace(/_/g, ' ')}</span>
                      </Badge>
                    ) : (
                      <Link
                        href="/settings/storage"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                      >
                        <Settings className="w-3 h-3" />
                        <span>Connect BYOS Storage</span>
                      </Link>
                    )}

                    <Link
                      href="/operations/selections"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground px-2 py-1 rounded-md border"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Advanced Board (Lightroom)</span>
                    </Link>
                  </div>
                </div>
                <CardDescription className="text-xs">
                  Upload event folders directly to your studio&apos;s connected Google Drive, AWS S3, or Cloudflare R2 and share the proofing gallery PIN link with the client.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                {!byosConfig.isConfigured && (
                  <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        Studio Cloud Storage (BYOS) Not Connected Yet
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        FRAMIQ stores zero photos on platform servers. Connect your Google Drive, AWS S3, or Cloudflare R2 to upload client proofing folders directly here.
                      </p>
                    </div>
                    <Link href="/settings/storage">
                      <Button size="sm" variant="outline" className="text-xs h-8 gap-1.5 border-amber-500/40 shrink-0">
                        <Settings className="w-3.5 h-3.5" />
                        <span>Configure Storage</span>
                      </Button>
                    </Link>
                  </div>
                )}

                {booking.clientSelections && booking.clientSelections.length > 0 ? (
                  booking.clientSelections.map((sel: any) => {
                    const photoCount = sel._count?.items ?? 0;
                    const shareLink = `${baseUrl}/gallery/selection/${sel.id}`;
                    const cleanCustomerPhone = (customer.phone || '').replace(/\D/g, '');
                    const waSharePhone =
                      cleanCustomerPhone.length === 10 ? `91${cleanCustomerPhone}` : cleanCustomerPhone;
                    const waShareMessage = encodeURIComponent(
                      `Hello ${customerName}, your photo proofing gallery for *${booking.title}* is ready!\n\n🔗 Open Gallery: ${shareLink}${
                        sel.pinCode ? `\n🔐 Gallery PIN: *${sel.pinCode}*` : ''
                      }`
                    );

                    return (
                      <div key={sel.id} className="p-4 rounded-xl border bg-background space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-bold text-foreground">{sel.title}</h4>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                              <span>{photoCount} photo{photoCount === 1 ? '' : 's'} uploaded</span>
                              {sel.pinCode && (
                                <span className="font-mono font-semibold text-foreground">• PIN: {sel.pinCode}</span>
                              )}
                              {sel.instructions && <span>• {sel.instructions}</span>}
                            </div>
                          </div>
                          <Badge variant="secondary" className="text-xs font-mono">{sel.status}</Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {byosConfig.isConfigured && (
                            <ByosFolderUploader
                              selectionId={sel.id}
                              selectionTitle={sel.title}
                              onUploadComplete={() => router.refresh()}
                              triggerButton={
                                <Button size="sm" className="text-xs h-8 gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white">
                                  <FolderUp className="w-3.5 h-3.5" />
                                  <span>Upload Event Folder (BYOS)</span>
                                </Button>
                              }
                            />
                          )}

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                navigator.clipboard.writeText(shareLink);
                                toast.success('Client proofing link copied!');
                              }
                            }}
                            className="text-xs h-8 gap-1.5"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Client Link</span>
                          </Button>

                          <a
                            href={
                              waSharePhone
                                ? `https://wa.me/${waSharePhone}?text=${waShareMessage}`
                                : `https://wa.me/?text=${waShareMessage}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-xs font-medium transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Share on WhatsApp</span>
                          </a>

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => router.push(`/gallery/selection/${sel.id}`)}
                            className="text-xs h-8 gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open Gallery</span>
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isUpdatingMilestone}
                            onClick={() => handleUpdateMilestone('ADVANCE_SELECTION')}
                            className="text-xs h-8 gap-1.5"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Mark Shared</span>
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isUpdatingMilestone}
                            onClick={() => handleUpdateMilestone('COMPLETE_SELECTION')}
                            className="text-xs h-8 gap-1.5 border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Mark Selection Completed</span>
                          </Button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-xl space-y-3">
                    <p>No selection boards found for this booking yet.</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button
                        size="sm"
                        disabled={isCreatingBoard}
                        onClick={handleCreateSelectionBoard}
                        className="text-xs h-8 gap-1.5"
                      >
                        {isCreatingBoard ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                        <span>Create Photo Selection Board</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => router.push('/operations/selections')}
                        className="text-xs h-8"
                      >
                        Open Selection Desk
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 5: POST-PRODUCTION */}
          <TabsContent value="post-prod" className="space-y-6 focus-visible:outline-none">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Photo Retouching Card */}
              <Card className="shadow-xs">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Wand2 className="w-4 h-4 text-primary" />
                      <CardTitle className="text-sm font-bold">Photo Retouching &amp; Album Design</CardTitle>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {booking.photoPostProdStatus || 'NOT_STARTED'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Master color grading, skin tone retouching, and album spread design.
                  </p>
                  <div className="flex items-center gap-2 pt-2">
                    <Button
                      size="sm"
                      disabled={isUpdatingMilestone}
                      onClick={() => handleUpdateMilestone('START_PHOTO_POST_PROD')}
                      className="text-xs h-8 font-semibold gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                    >
                      <Play className="w-3 h-3" />
                      Start Retouching
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isUpdatingMilestone}
                      onClick={() => handleUpdateMilestone('READY_PHOTO_REVIEW')}
                      className="text-xs h-8 font-semibold gap-1"
                    >
                      <Check className="w-3 h-3" />
                      Mark Ready for Review
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Video Editing Card */}
              <Card className="shadow-xs">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Film className="w-4 h-4 text-primary" />
                      <CardTitle className="text-sm font-bold">Cinematic Video &amp; Teaser Editing</CardTitle>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {booking.videoPostProdStatus || 'NOT_STARTED'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Cinematic cuts, teaser reels, multi-camera audio sync, and color mastering.
                  </p>
                  <div className="flex items-center gap-2 pt-2">
                    <Button
                      size="sm"
                      disabled={isUpdatingMilestone}
                      onClick={() => handleUpdateMilestone('START_VIDEO_POST_PROD')}
                      className="text-xs h-8 font-semibold gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                    >
                      <Play className="w-3 h-3" />
                      Start Video Editing
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isUpdatingMilestone}
                      onClick={() => handleUpdateMilestone('READY_VIDEO_REVIEW')}
                      className="text-xs h-8 font-semibold gap-1"
                    >
                      <Check className="w-3 h-3" />
                      Mark Ready for Review
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Linked AlbumProject Summary (if exists) */}
            {albumProject && (
              <Card className="shadow-2xs border-primary/20 bg-primary/5">
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-foreground truncate">
                          Album Project: {albumProject.title}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {albumProject.status}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {albumProject._count?.pages ?? albumProject.totalSheets ?? 0} spread(s)/page(s)
                        {albumProject.editor?.name ? ` • Designer: ${albumProject.editor.name}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {customer.portalAccessCode && (
                      <Link href={`/portal/${customer.portalAccessCode}/album/${albumProject.id}`}>
                        <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5">
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Album Proof</span>
                        </Button>
                      </Link>
                    )}
                    <Link href="/operations/post-production">
                      <Button size="sm" variant="ghost" className="h-8 text-xs gap-1">
                        <span>Post-Prod Studio</span>
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Inline WorkflowTasks & External Editor Magic Links */}
            <Card className="shadow-xs">
              <CardHeader className="pb-3 border-b">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ListChecks className="w-4 h-4 text-primary" />
                    <CardTitle className="text-sm font-bold">
                      Editing Workflow Tasks &amp; Editor Magic Links
                    </CardTitle>
                    <Badge variant="secondary" className="text-[10px]">
                      {workflowTasks.length} Task{workflowTasks.length === 1 ? '' : 's'}
                    </Badge>
                    {booking.postProductionJob?.status && (
                      <Badge variant="outline" className="text-[10px]">
                        Pipeline: {booking.postProductionJob.status}
                      </Badge>
                    )}
                  </div>

                  <Link
                    href="/operations/post-production"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground px-2.5 py-1 rounded-md border"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Kanban Board (All Projects)</span>
                  </Link>
                </div>
                <CardDescription className="text-xs">
                  Assign in-house or external editors, update task progress, and share zero-login `/portal/editor/[token]` Magic Links.
                </CardDescription>
              </CardHeader>

              <CardContent className="pt-4 space-y-3">
                {workflowTasks.length === 0 ? (
                  <div className="p-6 text-center border border-dashed rounded-xl space-y-3">
                    <p className="text-xs text-muted-foreground">
                      No editing tasks initialized for this booking yet.
                    </p>
                    <Button
                      size="sm"
                      disabled={isInitializingTasks}
                      onClick={handleInitializeTasks}
                      className="text-xs h-8 gap-1.5"
                    >
                      {isInitializingTasks ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{isInitializingTasks ? 'Initializing...' : 'Initialize Default Tasks'}</span>
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {workflowTasks.map((task: any) => {
                      const isTaskUpdating = updatingTaskId === task.id;
                      const editorMagicUrl = task.editorToken
                        ? `${baseUrl}/portal/editor/${task.editorToken}`
                        : null;
                      const editorWaText = editorMagicUrl
                        ? encodeURIComponent(
                            `Hi ${task.user?.name || 'Editor'}, here is your editing portal link for *${booking.title}* (${task.taskType || task.type}): ${editorMagicUrl}`
                          )
                        : '';
                      const cleanEditorPhone = (task.user?.phone || '').replace(/\D/g, '');
                      const normalizedEditorPhone =
                        cleanEditorPhone.length === 10 ? `91${cleanEditorPhone}` : cleanEditorPhone;

                      return (
                        <div
                          key={task.id}
                          className="p-3 rounded-xl border bg-muted/20 flex flex-col xl:flex-row xl:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className="text-[10px] font-bold border-primary/30 text-primary">
                                {(task.type || 'PHOTO_EDITING').replace(/_/g, ' ')}
                              </Badge>
                              <span className="text-xs font-bold text-foreground">
                                {task.taskType || task.type.replace(/_/g, ' ')}
                              </span>
                              {task.revisionsCount > 0 && (
                                <Badge variant="secondary" className="text-[9px] bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                  Rev #{task.revisionsCount}
                                </Badge>
                              )}
                            </div>
                            {task.notes && (
                              <p className="text-[11px] text-muted-foreground line-clamp-1">{task.notes}</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <select
                              disabled={isTaskUpdating}
                              value={task.status}
                              onChange={(e) =>
                                handleUpdateWorkflowTask(task.id, { status: e.target.value })
                              }
                              aria-label="Task Status"
                              className="h-8 text-[11px] px-2 rounded-md border bg-background text-foreground font-medium"
                            >
                              {WORKFLOW_TASK_STATUSES.map((st) => (
                                <option key={st.value} value={st.value}>
                                  {st.label}
                                </option>
                              ))}
                            </select>

                            <select
                              disabled={isTaskUpdating}
                              value={task.assignedTo || ''}
                              onChange={(e) =>
                                handleUpdateWorkflowTask(task.id, {
                                  assignedEditorId: e.target.value || null,
                                })
                              }
                              aria-label="Assign Editor"
                              className="h-8 text-[11px] px-2 rounded-md border bg-background text-foreground max-w-[165px]"
                            >
                              <option value="">Unassigned Editor</option>
                              {availableEditors.map((ed) => (
                                <option key={ed.id} value={ed.id}>
                                  {ed.name} {ed.designation ? `(${ed.designation})` : ''}
                                </option>
                              ))}
                            </select>

                            <input
                              type="date"
                              disabled={isTaskUpdating}
                              value={
                                task.dueDate
                                  ? new Date(task.dueDate).toISOString().slice(0, 10)
                                  : ''
                              }
                              onChange={(e) =>
                                handleUpdateWorkflowTask(task.id, {
                                  dueDate: e.target.value || null,
                                })
                              }
                              aria-label="Task Due Date"
                              className="h-8 text-[11px] px-2 rounded-md border bg-background text-foreground"
                            />

                            {editorMagicUrl ? (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                      navigator.clipboard.writeText(editorMagicUrl);
                                      toast.success('Editor Magic Link copied to clipboard!');
                                    }
                                  }}
                                  className="h-8 text-[11px] px-2.5 gap-1"
                                  title="Copy /portal/editor/[token] link"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>Magic Link</span>
                                </Button>

                                <a
                                  href={
                                    normalizedEditorPhone
                                      ? `https://wa.me/${normalizedEditorPhone}?text=${editorWaText}`
                                      : `https://wa.me/?text=${editorWaText}`
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[11px] font-medium"
                                  title="Share Editor Magic Link on WhatsApp"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>WhatsApp</span>
                                </a>
                              </>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isTaskUpdating}
                                onClick={() =>
                                  handleUpdateWorkflowTask(task.id, { generateMagicLink: true })
                                }
                                className="h-8 text-[11px] px-2.5 gap-1"
                              >
                                <Link2 className="w-3 h-3" />
                                <span>Magic Link</span>
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 6: CLIENT APPROVALS */}
          <TabsContent value="approval" className="space-y-6 focus-visible:outline-none">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="shadow-xs">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckSquare className="w-4 h-4 text-primary" />
                      <CardTitle className="text-sm font-bold">1. 3D Album Layout Approval</CardTitle>
                    </div>
                    <Badge variant="outline" className={booking.albumClientApproved ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs' : 'text-xs'}>
                      {booking.albumClientApproved ? '✓ Approved' : 'Pending Client Review'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Client proofing of the flipbook photobook spreads and binding options.
                  </p>
                  <Button
                    size="sm"
                    disabled={isUpdatingMilestone}
                    onClick={() => handleUpdateMilestone('APPROVE_ALBUM', approvalNotesInput || undefined)}
                    className="w-full text-xs h-9 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve Album Layout for Master Printing
                  </Button>
                </CardContent>
              </Card>

              <Card className="shadow-xs">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Film className="w-4 h-4 text-primary" />
                      <CardTitle className="text-sm font-bold">2. Cinematic Film Cut Approval</CardTitle>
                    </div>
                    <Badge variant="outline" className={booking.videoClientApproved ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs' : 'text-xs'}>
                      {booking.videoClientApproved ? '✓ Approved' : 'Pending Client Review'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Client feedback and final cut sign-off for cinematic wedding film & reels.
                  </p>
                  <Button
                    size="sm"
                    disabled={isUpdatingMilestone}
                    onClick={() => handleUpdateMilestone('APPROVE_VIDEO', approvalNotesInput || undefined)}
                    className="w-full text-xs h-9 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve Final Video Cut
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 7: DELIVERABLE HANDOVER */}
          <TabsContent value="handover" className="space-y-6 focus-visible:outline-none">
            <Card className="shadow-xs">
              <CardHeader className="pb-3 border-b">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PackageCheck className="w-4 h-4 text-primary" />
                    <CardTitle className="text-sm font-bold">Final Deliverables & Official Handover (Stage 4.7)</CardTitle>
                  </div>
                  <Badge variant="outline" className={booking.deliverableStatus === 'DELIVERED' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs' : 'text-xs'}>
                    {booking.deliverableStatus === 'DELIVERED' ? '✓ Delivered' : 'Pending Delivery'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Delivery Medium</Label>
                    <Input
                      value={handoverMedium}
                      onChange={(e) => setHandoverMedium(e.target.value)}
                      placeholder="e.g. Master Pen Drive (64GB) + High-Res Cloud Drive"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Delivery / Courier Notes</Label>
                    <Input
                      value={handoverNotes}
                      onChange={(e) => setHandoverNotes(e.target.value)}
                      placeholder="e.g. Handed over in studio / Courier AWB #4928190"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                {booking.deliveredAt && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300">
                    Handed over on: {formatDate(booking.deliveredAt, 'dd MMM yyyy, hh:mm a')}
                    {booking.deliverableNotes && <div className="text-[11px] mt-0.5 font-mono">{booking.deliverableNotes}</div>}
                  </div>
                )}

                {balanceDue > 0 && booking.deliverableStatus !== 'DELIVERED' && (
                  <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Unpaid balance of <strong>₹{balanceDue.toLocaleString('en-IN')}</strong> remaining before final handover.
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setIsPaymentModalOpen(true)}
                      className="h-7 text-[11px] border-amber-500/40 shrink-0"
                    >
                      Collect Balance First
                    </Button>
                  </div>
                )}

                <Button
                  size="sm"
                  disabled={isUpdatingMilestone}
                  onClick={() => {
                    if (balanceDue > 0 && booking.deliverableStatus !== 'DELIVERED') {
                      setShowDeliveryBalanceConfirm(true);
                    } else {
                      handleUpdateMilestone(
                        'DELIVER_FINAL',
                        handoverNotes.trim() || undefined,
                        handoverMedium.trim() || undefined
                      );
                    }
                  }}
                  className="text-xs h-9 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  Mark Final Deliverable Handed Over (Marks Booking COMPLETED)
                </Button>
              </CardContent>
            </Card>

            {/* Journey Tracker Component */}
            <div className="bg-card border rounded-2xl p-6 shadow-2xs">
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4">
                Live Production & Post-Sale Journey Timeline
              </h3>
              <JourneyTracker
                status={booking.journeyStatus || 'BOOKED'}
                bookingTitle={booking.title}
                eventDate={dateStr}
                location={booking.location}
              />
            </div>
          </TabsContent>

          {/* TAB 8: OFFICIAL VOUCHER */}
          <TabsContent value="voucher" className="space-y-6 focus-visible:outline-none">
            {/* Journey Tracker Component */}
            <div className="bg-card border rounded-2xl p-6 shadow-2xs print:hidden">
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4">
                Production & Post-Sale Journey Status
              </h3>
              <JourneyTracker
                status={booking.journeyStatus || 'BOOKED'}
                bookingTitle={booking.title}
                eventDate={dateStr}
                location={booking.location}
              />
            </div>

            {/* Printable Voucher Document */}
            <BookingVoucherDocument booking={voucherData} />
          </TabsContent>
        </Tabs>
      </div>

      {/* Record Payment Modal */}
      <RecordBookingPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        bookingId={booking.id}
        bookingNumber={booking.bookingNumber}
        clientName={customerName}
        initialTotalAmount={totalAmount}
        initialPaidAmount={advanceAmount}
        initialBalanceDue={balanceDue}
        initialHasInvoice={Boolean(invoice)}
        initialInvoiceNumber={invoice?.invoiceNumber || null}
      />

      {/* Inline + Add Project Freelancer Modal */}
      <Dialog open={showAddFreelancerModal} onOpenChange={setShowAddFreelancerModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-amber-600" />
              <span>{editingFreelancerId ? 'Edit Project Freelancer' : 'Add Project Freelancer'}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              External freelancers do not create ERP login accounts. They receive shoot details via WhatsApp Magic Link.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateProjectFreelancer} className="space-y-3 pt-1 max-h-[75vh] overflow-y-auto pr-1">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Full Name *</Label>
              <Input
                value={newFreeName}
                onChange={(e) => setNewFreeName(e.target.value)}
                placeholder="e.g. Vikram Kulkarni"
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Mobile Number *</Label>
                <Input
                  value={newFreePhone}
                  onChange={(e) => setNewFreePhone(e.target.value)}
                  placeholder="+91 98220 12345"
                  className="h-9 text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">WhatsApp Number</Label>
                <Input
                  value={newFreeWhatsapp}
                  onChange={(e) => setNewFreeWhatsapp(e.target.value)}
                  placeholder="Same as mobile if blank"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Specialty *</Label>
                <Input
                  value={newFreeSpecialty}
                  onChange={(e) => setNewFreeSpecialty(e.target.value)}
                  placeholder="e.g. Drone Pilot / Candid"
                  className="h-9 text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Default Day Rate (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  value={newFreeDayRate}
                  onChange={(e) => setNewFreeDayRate(e.target.value)}
                  placeholder="e.g. 6500"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {/* Optional Collapsible Payout Bank / UPI Details (Restricted to Owner/Admin/Finance) */}
            {canManageFreelancerBank ? (
              <div className="rounded-lg border bg-muted/20 p-2.5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowFreelancerBankFields((prev) => !prev)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-foreground"
                >
                  <span className="flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-primary" />
                    Bank / UPI Details (Optional — for Payouts)
                  </span>
                  <span className="text-[11px] text-primary font-medium">
                    {showFreelancerBankFields ? 'Hide' : 'Add / Edit'}
                  </span>
                </button>

                {showFreelancerBankFields && (
                  <div className="space-y-2.5 pt-1 border-t border-border/60">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">UPI ID</Label>
                        <Input
                          value={newFreeUpi}
                          onChange={(e) => setNewFreeUpi(e.target.value)}
                          placeholder="e.g. vikram@okaxis"
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">PAN Number (TDS)</Label>
                        <Input
                          value={newFreePan}
                          onChange={(e) => setNewFreePan(e.target.value.toUpperCase())}
                          placeholder="e.g. ABCDE1234F"
                          maxLength={10}
                          className="h-8 text-xs font-mono uppercase"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">Account Holder Name</Label>
                        <Input
                          value={newFreeAccHolder}
                          onChange={(e) => setNewFreeAccHolder(e.target.value)}
                          placeholder="Name as per bank"
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">Bank Name</Label>
                        <Input
                          value={newFreeBankName}
                          onChange={(e) => setNewFreeBankName(e.target.value)}
                          placeholder="e.g. HDFC Bank"
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">Bank Account Number</Label>
                        <Input
                          value={newFreeAccNum}
                          onChange={(e) => setNewFreeAccNum(e.target.value)}
                          placeholder="9-18 digit account no."
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">IFSC Code</Label>
                        <Input
                          value={newFreeIfsc}
                          onChange={(e) => setNewFreeIfsc(e.target.value.toUpperCase())}
                          placeholder="e.g. HDFC0001234"
                          maxLength={11}
                          className="h-8 text-xs font-mono uppercase"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground flex items-center gap-2">
                <Landmark className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                <span>
                  Bank / UPI details are hidden and restricted to Studio Owner, Admin, and Finance roles.
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowAddFreelancerModal(false)}
                className="text-xs h-8"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isCreatingFreelancer}
                className="text-xs h-8 font-semibold bg-amber-600 hover:bg-amber-700 text-white gap-1.5"
              >
                {isCreatingFreelancer ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UserPlus className="w-3.5 h-3.5" />
                )}
                <span>
                  {isCreatingFreelancer
                    ? 'Saving...'
                    : editingFreelancerId
                    ? 'Update Freelancer'
                    : 'Save & Select Freelancer'}
                </span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unpaid Balance Warning Confirmation on Final Handover */}
      <Dialog open={showDeliveryBalanceConfirm} onOpenChange={setShowDeliveryBalanceConfirm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4" />
              <span>Unpaid Balance Remaining</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              This booking still has an unpaid balance of{' '}
              <strong>₹{balanceDue.toLocaleString('en-IN')}</strong>. Would you like to record the payment first, or finalize delivery on credit (marks Booking COMPLETED)?
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowDeliveryBalanceConfirm(false)}
              className="text-xs h-8"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setShowDeliveryBalanceConfirm(false);
                setIsPaymentModalOpen(true);
              }}
              className="text-xs h-8 gap-1.5"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Record Payment</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isUpdatingMilestone}
              onClick={async () => {
                setShowDeliveryBalanceConfirm(false);
                await handleUpdateMilestone(
                  'DELIVER_FINAL',
                  handoverNotes.trim() || undefined,
                  handoverMedium.trim() || undefined
                );
              }}
              className="text-xs h-8 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span>Deliver on Credit &amp; Complete</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

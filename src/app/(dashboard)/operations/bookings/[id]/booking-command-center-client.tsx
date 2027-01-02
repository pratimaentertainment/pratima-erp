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
  Link2Off,
  RotateCw,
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
  rotateEditorTokenAction,
  revokeEditorTokenAction,
} from '@/actions/editor-portal.actions';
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
import { DriveFolderAccessControls } from '@/components/gallery/drive-folder-access-controls';
import { FaceSearchControls } from '@/components/gallery/face-search-controls';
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
import { useTranslation } from '@/providers/i18n-context';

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
  { value: 'PENDING', key: 'bookings.workTaskStatuses.pending' },
  { value: 'TODO', key: 'bookings.workTaskStatuses.todo' },
  { value: 'IN_PROGRESS', key: 'bookings.workTaskStatuses.inProgress' },
  { value: 'REVIEW', key: 'bookings.workTaskStatuses.review' },
  { value: 'CLIENT_REVIEW', key: 'bookings.workTaskStatuses.clientReview' },
  { value: 'CHANGES_REQUESTED', key: 'bookings.workTaskStatuses.changesRequested' },
  { value: 'APPROVED', key: 'bookings.workTaskStatuses.approved' },
  { value: 'COMPLETED', key: 'bookings.workTaskStatuses.completed' },
];

export function BookingCommandCenterClient({ initialData }: BookingCommandCenterClientProps) {
  const { t } = useTranslation();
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
  const [boardDeadlinePreset, setBoardDeadlinePreset] = React.useState<'NONE' | '7' | '14' | '30'>('NONE');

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
        toast.success(t('bookings.toastPinResetSuccess'));
        router.refresh();
      } else {
        toast.error(res.error || t('bookings.toastPinResetFailed'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('bookings.toastPinResetFailed'));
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
            ? t('bookings.toastEditorLinkReady')
            : t('bookings.toastTaskUpdated')
        );
        router.refresh();
      } else {
        toast.error(res.error || t('bookings.toastTaskUpdateFailed'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('bookings.toastTaskUpdateFailed'));
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleRotateEditorToken = async (taskId: string) => {
    if (typeof window !== 'undefined' && !window.confirm(t('bookings.confirmRotateEditorLink'))) {
      return;
    }
    setUpdatingTaskId(taskId);
    try {
      const res = await rotateEditorTokenAction(taskId);
      if (res.success) {
        toast.success(t('bookings.toastEditorLinkRotated'));
        router.refresh();
      } else {
        toast.error(res.error || t('bookings.toastTaskUpdateFailed'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('bookings.toastTaskUpdateFailed'));
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleRevokeEditorToken = async (taskId: string) => {
    if (typeof window !== 'undefined' && !window.confirm(t('bookings.confirmRevokeEditorLink'))) {
      return;
    }
    setUpdatingTaskId(taskId);
    try {
      const res = await revokeEditorTokenAction(taskId);
      if (res.success) {
        toast.success(t('bookings.toastEditorLinkRevoked'));
        router.refresh();
      } else {
        toast.error(res.error || t('bookings.toastTaskUpdateFailed'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('bookings.toastTaskUpdateFailed'));
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleInitializeTasks = async () => {
    setIsInitializingTasks(true);
    try {
      const res = await initializeBookingWorkflowTasksAction(booking.id);
      if (res.success) {
        toast.success(res.message || t('bookings.toastTasksInitialized'));
        router.refresh();
      } else {
        toast.error(res.error || t('bookings.toastTasksInitFailed'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('bookings.toastTasksInitFailed'));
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
        toast.success(t('bookings.toastShootCompleted'));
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
        toast.success(t('bookings.toastMilestoneSynced'));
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
          ? t('bookings.toastSelectMemberOrFreelancer')
          : t('bookings.toastSelectInHouse')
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
        toast.success(t('bookings.toastCrewAssigned'));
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
      toast.error(t('bookings.toastNeedFreelancerDetails'));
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
          ? t('bookings.toastFreelancerUpdated', { name: saved.name })
          : t('bookings.toastFreelancerAdded', { name: saved.name })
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
        toast.success(res.message || t('bookings.toastCrewUnassigned'));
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
      toast.error(t('bookings.toastNeedPrimaryPath'));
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
        toast.success(res.message || t('bookings.toastRawVerified'));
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

  const getSelectionPhotoCount = (sel: any): number => {
    const itemCount = sel._count?.items || 0;
    const folderPhotoCount = Array.isArray(sel.galleryFolders)
      ? sel.galleryFolders.reduce((sum: number, f: any) => sum + (f._count?.photos || 0), 0)
      : 0;
    return Math.max(itemCount, folderPhotoCount);
  };

  const handleCreateSelectionBoard = async () => {
    if (!booking.customerId) {
      toast.error(t('bookings.toastNeedCustomerBoard'));
      return;
    }
    setIsCreatingBoard(true);
    try {
      const deadlineDate =
        boardDeadlinePreset !== 'NONE'
          ? new Date(Date.now() + Number(boardDeadlinePreset) * 24 * 60 * 60 * 1000).toISOString()
          : null;
      const res = await createSelectionBoardAction({
        customerId: booking.customerId,
        eventBookingId: booking.id,
        title: `${booking.title} — Photo Selection`,
        galleryMode: 'SELECTION',
        selectionDeadline: deadlineDate,
        allowDownloads: false,
        applyWatermark: true,
      });

      if (res.success) {
        toast.success(t('bookings.toastBoardCreated'));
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
      toast.error(t('bookings.toastSelectEquipment'));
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
      toast.error(t('bookings.toastSelectVehicle'));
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
      toast.error(t('bookings.toastFunctionNameRequired'));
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

      toast.success(t('bookings.toastFunctionCreated', { name: newSubEventName }));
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
          t('bookings.toastCallSheetSaved', { count: res.data.dispatchesCount || 0 })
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
      toast.error(t('bookings.toastCallTimeRequired'));
      return;
    }
    if (editGoogleMapsUrl.trim() && !sanitizeHttpsUrl(editGoogleMapsUrl)) {
      toast.error(t('bookings.toastMapsHttpsRequired'));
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

      toast.success(res.message || t('bookings.toastVenueUpdated'));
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
    toast.success(t('bookings.toastCopiedVenueFrom', { name: prevSubEvent.name }));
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
                <span>{t('bookings.backToBookings')}</span>
              </Link>
              <span>•</span>
              <span className="font-semibold text-foreground/80">{t('bookings.projectWorkspace')}</span>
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
              <span>{t('bookings.recordPaymentPlus')}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  navigator.clipboard.writeText(voucherUrl);
                  toast.success(t('bookings.toastVoucherLinkCopied'));
                }
              }}
              className="text-xs h-9 gap-1.5"
            >
              <Copy className="w-3.5 h-3.5 text-muted-foreground" />
              <span>{t('bookings.copyLink')}</span>
            </Button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 px-3 rounded-lg shadow-2xs transition-colors"
            >
              <MessageCircle className="w-4 h-4 fill-white" />
              <span>{t('bookings.shareVoucher')}</span>
            </a>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setActiveTab('voucher')}
              className="text-xs h-9 gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('bookings.printVoucher')}</span>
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
                {t('bookings.totalBudget')}
              </span>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="text-xl font-bold font-heading text-foreground">
                ₹{totalAmount.toLocaleString('en-IN')}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {isPaid ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {t('bookings.fullySettled')}
                  </span>
                ) : (
                  <span>
                    {t('bookings.duePrefix', { amount: `₹${balanceDue.toLocaleString('en-IN')}` })}
                  </span>
                )}
              </p>
            </CardContent>
          </Card>

          <Card className="shadow-2xs">
            <CardHeader className="pb-1.5 pt-4 px-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t('bookings.functionsDays')}
              </span>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="text-xl font-bold font-heading text-foreground">
                {subEvents.length}{' '}
                <span className="text-xs font-normal text-muted-foreground">{t('bookings.subEventsUnit')}</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">{t('bookings.shootTimeline')}</p>
            </CardContent>
          </Card>

          <Card className="shadow-2xs">
            <CardHeader className="pb-1.5 pt-4 px-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t('bookings.crewAllocated')}
              </span>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="text-xl font-bold font-heading text-primary">
                {totalAssignedCrew}{' '}
                <span className="text-xs font-normal text-muted-foreground">{t('bookings.staffSlots')}</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">{t('bookings.crewSubtitle')}</p>
            </CardContent>
          </Card>

          <Card className="shadow-2xs">
            <CardHeader className="pb-1.5 pt-4 px-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t('bookings.gearReserved')}
              </span>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="text-xl font-bold font-heading text-emerald-600 dark:text-emerald-400">
                {totalAllocatedGear}{' '}
                <span className="text-xs font-normal text-muted-foreground">{t('bookings.itemsUnit')}</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">{t('bookings.gearSubtitle')}</p>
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
                      {t('bookings.reconciliationTitle')}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {t('bookings.reconciliationDesc')}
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
                    {t('bookings.netMarginBadge', { pct: financialSummary.marginPercent })}
                  </Badge>

                  <Button
                    size="sm"
                    onClick={() => setIsPaymentModalOpen(true)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-8 px-3 gap-1.5 shadow-2xs"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>{t('bookings.recordPayment')}</span>
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3 rounded-xl bg-background border space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">{t('bookings.billedRevenue')}</span>
                <span className="text-sm sm:text-base font-bold text-foreground">
                  ₹{financialSummary.billedRevenue.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  {t('bookings.collectedPrefix', {
                    amount: `₹${financialSummary.collectedRevenue.toLocaleString('en-IN')}`,
                  })}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-background border space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">{t('bookings.pendingDue')}</span>
                <span className={`text-sm sm:text-base font-bold ${financialSummary.pendingDue > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'}`}>
                  ₹{financialSummary.pendingDue.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  {financialSummary.pendingDue === 0 ? t('bookings.fullyCollected') : t('bookings.paymentPending')}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-background border space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">{t('bookings.crewLiabilities')}</span>
                <span className="text-sm sm:text-base font-bold text-foreground">
                  ₹{financialSummary.crewLiability.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  {t('bookings.agreedWages')}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-background border space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">{t('bookings.directExpenses')}</span>
                <span className="text-sm sm:text-base font-bold text-foreground">
                  ₹{financialSummary.directExpenses.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-muted-foreground block">
                  {t('bookings.vouchersCount', { count: financialSummary.vouchers?.length || 0 })}
                </span>
              </div>

              <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-1">
                <span className="text-[10px] uppercase font-bold text-emerald-800 dark:text-emerald-300 block">{t('bookings.netShootProfit')}</span>
                <span className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-400">
                  ₹{financialSummary.netProfit.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-emerald-600/80 block">
                  {t('bookings.preTaxMargin')}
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
          const hasSelectionPhotos = selectionsList.some((s: any) => getSelectionPhotoCount(s) > 0);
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
            { id: 'overview', num: 1, label: t('bookings.stepBooked'), done: booking.status !== 'CANCELLED' },
            { id: 'crew', num: 2, label: t('bookings.stepCrewGear'), done: isCrewStageDone },
            { id: 'shoot-raw', num: 3, label: t('bookings.stepRawBackup'), done: isRawDone },
            { id: 'selection', num: 4, label: t('bookings.stepSelection'), done: isSelectionDone },
            { id: 'post-prod', num: 5, label: t('bookings.stepEditing'), done: isEditingDone },
            { id: 'approval', num: 6, label: t('bookings.stepApprovals'), done: isApprovalDone },
            { id: 'handover', num: 7, label: t('bookings.stepDelivered'), done: isDeliveredDone },
          ];
          const firstIncompleteIdx = steps.findIndex((st) => !st.done);

          return (
            <Card className="p-3 sm:p-4 shadow-2xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {steps.map((step, idx) => {
                  const isCurrent = idx === firstIncompleteIdx;
                  return (
                    <button
                      key={step.id}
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
                            ? t('bookings.statusDone')
                            : step.id === 'selection' && hasSelectionPhotos
                            ? t('bookings.statusShared')
                            : isCurrent
                            ? t('bookings.statusNextStep')
                            : t('bookings.statusPending')}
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
                <span>{t('bookings.tabOverview')}</span>
              </TabsTrigger>

              <TabsTrigger
                value="crew"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" />
                <span>{t('bookings.tabCrew')}</span>
              </TabsTrigger>

              <TabsTrigger
                value="gear"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{t('bookings.tabGear')}</span>
              </TabsTrigger>

              <TabsTrigger
                value="shoot-raw"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>{t('bookings.tabShootRaw')}</span>
                {booking.rawDataStatus === 'BACKED_UP' && (
                  <span className="text-[9px] bg-emerald-500/20 text-emerald-500 font-bold px-1 rounded">✓</span>
                )}
              </TabsTrigger>

              <TabsTrigger
                value="selection"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{t('bookings.tabSelection')}</span>
              </TabsTrigger>

              <TabsTrigger
                value="post-prod"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>{t('bookings.tabPostProd')}</span>
              </TabsTrigger>

              <TabsTrigger
                value="approval"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{t('bookings.tabApprovals')}</span>
                {(booking.albumClientApproved || booking.videoClientApproved) && (
                  <span className="text-[9px] bg-emerald-500/20 text-emerald-500 font-bold px-1 rounded">✓</span>
                )}
              </TabsTrigger>

              <TabsTrigger
                value="handover"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>{t('bookings.tabHandover')}</span>
                {booking.deliverableStatus === 'DELIVERED' && (
                  <span className="text-[9px] bg-emerald-500/20 text-emerald-500 font-bold px-1 rounded">✓</span>
                )}
              </TabsTrigger>

              <TabsTrigger
                value="voucher"
                className="data-[state=active]:bg-background data-[state=active]:text-foreground text-xs py-2 px-3 rounded-lg font-medium flex items-center gap-1.5 ml-auto"
              >
                <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                <span>{t('bookings.tabOfficialVoucher')}</span>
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
                  (s: any) => s.status === 'DRAFT' || getSelectionPhotoCount(s) === 0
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
                      ? t('bookings.checklist.crewAddDates')
                      : missingCrew
                      ? t('bookings.checklist.crewMissingCount', { count: missingCrewSubEvents.length })
                      : t('bookings.checklist.crewAssignedAll', { count: subEvents.length }),
                  subtitle: t('bookings.checklist.crewSub'),
                  done: !missingCrew,
                  actionLabel: missingCrew ? t('bookings.checklist.assignCrewBtn') : t('bookings.checklist.reviewBtn'),
                  onAction: () => setActiveTab('crew'),
                },
                {
                  key: 'callsheet',
                  title: missingCallSheet
                    ? t('bookings.checklist.callSheetMissing')
                    : t('bookings.checklist.callSheetSavedCount', { count: booking.callSheets.length }),
                  subtitle: t('bookings.checklist.callSheetSub'),
                  done: !missingCallSheet,
                  actionLabel: missingCallSheet ? t('bookings.checklist.sendCallSheetBtn') : t('bookings.checklist.viewBtn'),
                  onAction: () => setActiveTab('crew'),
                },
                {
                  key: 'raw',
                  title: rawNotBackedUp
                    ? t('bookings.checklist.rawVerify')
                    : t('bookings.checklist.rawVerified'),
                  subtitle: t('bookings.checklist.rawSub'),
                  done: !rawNotBackedUp,
                  actionLabel: rawNotBackedUp ? t('bookings.checklist.verifyBackupBtn') : t('bookings.checklist.viewBtn'),
                  onAction: () => setActiveTab('shoot-raw'),
                },
                {
                  key: 'selection',
                  title: selectionNotReady
                    ? t('bookings.checklist.selectionUpload')
                    : t('bookings.checklist.selectionShared'),
                  subtitle: t('bookings.checklist.selectionSub'),
                  done: !selectionNotReady,
                  actionLabel: selectionNotReady ? t('bookings.checklist.uploadPhotosBtn') : t('bookings.checklist.openBtn'),
                  onAction: () => setActiveTab('selection'),
                },
                {
                  key: 'editing',
                  title:
                    workflowTasks.length === 0
                      ? t('bookings.checklist.editingInit')
                      : hasEditingAttention
                      ? t('bookings.checklist.editingPending')
                      : t('bookings.checklist.editingDone'),
                  subtitle: t('bookings.checklist.editingSub'),
                  done: !hasEditingAttention,
                  actionLabel: hasEditingAttention ? t('bookings.checklist.manageEditingBtn') : t('bookings.checklist.viewBtn'),
                  onAction: () => setActiveTab('post-prod'),
                },
                {
                  key: 'payment',
                  title: hasBalanceDue
                    ? t('bookings.checklist.paymentCollect', {
                        amount: `₹${balanceDue.toLocaleString('en-IN')}`,
                      })
                    : t('bookings.checklist.paymentSettled'),
                  subtitle: t('bookings.checklist.paymentSub', {
                    paid: `₹${advanceAmount.toLocaleString('en-IN')}`,
                    total: `₹${totalAmount.toLocaleString('en-IN')}`,
                  }),
                  done: !hasBalanceDue,
                  actionLabel: hasBalanceDue ? t('bookings.recordPayment') : t('bookings.checklist.viewLedgerBtn'),
                  onAction: () => setIsPaymentModalOpen(true),
                },
                {
                  key: 'handover',
                  title: pendingHandover
                    ? t('bookings.checklist.handoverPending')
                    : t('bookings.checklist.handoverDone'),
                  subtitle: t('bookings.checklist.handoverSub'),
                  done: !pendingHandover,
                  actionLabel: pendingHandover ? t('bookings.checklist.finalizeHandoverBtn') : t('bookings.checklist.viewBtn'),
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
                          <CardTitle className="text-sm font-bold">{t('bookings.smartChecklistTitle')}</CardTitle>
                        </div>
                        <Badge variant="outline" className="text-[11px] font-semibold">
                          {t('bookings.checklistRatio', { done: completedCount, total: checklistItems.length })}
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        {t('bookings.smartChecklistDesc')}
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
                            <CardTitle className="text-sm font-bold">{t('bookings.portalAccessTitle')}</CardTitle>
                          </div>
                          <Badge
                            variant="outline"
                            className={
                              customer.hasPortalPin || generatedPortalCreds
                                ? 'text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                : 'text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                            }
                          >
                            {customer.hasPortalPin || generatedPortalCreds ? t('bookings.pinActive') : t('bookings.pinNotSet')}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4 space-y-3">
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="p-2.5 rounded-lg bg-muted/30 border">
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">{t('bookings.clientLabel')}</span>
                            <span className="font-semibold text-foreground truncate block">{customerName}</span>
                            <span className="text-[11px] text-muted-foreground block">
                              {customer.phone || customer.whatsapp || t('bookings.noPhone')}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-muted/30 border">
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                              {t('bookings.portalCode')}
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
                                {t('bookings.newPinShownOnce')}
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
                                    toast.success(t('bookings.toastPortalCredsCopied'));
                                  }
                                }}
                                className="h-7 text-[11px] gap-1"
                              >
                                <Copy className="w-3 h-3" />
                                <span>{t('bookings.copyCredentials')}</span>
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
                                <span>{t('bookings.sendViaWhatsapp')}</span>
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
                            <span>{isResettingPin ? t('bookings.generatingPin') : t('bookings.resetSharePin')}</span>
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
                            <CardTitle className="text-sm font-bold">{t('bookings.installmentsLedgerTitle')}</CardTitle>
                          </div>
                          <Link
                            href="/finance/invoices"
                            className="text-[11px] text-primary hover:underline flex items-center gap-1"
                          >
                            <span>{t('bookings.invoicesLink')}</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4 space-y-3">
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="p-2 rounded-lg bg-muted/30 border">
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">{t('bookings.agreedCol')}</span>
                            <span className="text-xs font-bold text-foreground">
                              ₹{totalAmount.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                            <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300 block">
                              {t('bookings.paidCol')}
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
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">{t('bookings.dueCol')}</span>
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
                            {t('bookings.noInstallmentsYet')}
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
                                    {p.transactionRef ? ` • ${t('bookings.refPrefix', { ref: p.transactionRef })}` : ''}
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
                          <span>{t('bookings.recordBalancePayment')}</span>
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
                                <span>{t('bookings.addStudioBankCta')}</span>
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
                                <span>{t('bookings.shareBankUpiWhatsapp')}</span>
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
                              {t('bookings.functionsVenuesTitle', { count: subEvents.length })}
                            </CardTitle>
                            {functionsMissingDetails.length > 0 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                              >
                                {t('bookings.functionsMissingCount', { count: functionsMissingDetails.length })}
                              </Badge>
                            )}
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setActiveTab('crew')}
                            className="h-7 text-xs gap-1"
                          >
                            <span>{t('bookings.manageInCrewTab')}</span>
                            <ArrowRight className="w-3 h-3" />
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4">
                        {subEvents.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            {t('bookings.noFunctionsCrewHint')}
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
                                          {t('bookings.muhuratLabel', { time: formatTimeDisplay(se.eventStartTime) })}
                                        </Badge>
                                      )}
                                      {csStatus.detailsChanged && (
                                        <Badge
                                          variant="outline"
                                          className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                        >
                                          {t('bookings.detailsChangedBadge')}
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
                                            {t('bookings.venueNotSetYet')}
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
                                          <span>{hasExplicitMapPin(se.googleMapsUrl) ? t('bookings.openMap') : t('bookings.searchVenue')}</span>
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
                                    {t('bookings.editVenueTime')}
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
                  {t('bookings.addSubEventTitle')}
                </CardTitle>
                <CardDescription className="text-xs">
                  {t('bookings.addSubEventDesc')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateSubEvent} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">{t('bookings.functionNameStar')}</label>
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
                    <label className="text-[11px] font-semibold text-muted-foreground">{t('bookings.eventDateStar')}</label>
                    <input
                      type="date"
                      required
                      value={newSubEventDate}
                      onChange={(e) => setNewSubEventDate(e.target.value)}
                      className="w-full text-xs h-9 px-3 rounded-md border bg-background text-foreground"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">{t('bookings.callTimesStar')}</label>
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
                    <label className="text-[11px] font-semibold text-muted-foreground">{t('quotations.venueLocationLabel')}</label>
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
                      <span>{t('bookings.saveFunction')}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowAddSubEvent(false)}
                      className="text-xs h-9"
                    >
                      {t('common.cancel')}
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
                <span className="text-xs font-semibold text-muted-foreground mr-1">{t('bookings.functionLabel')}</span>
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
                      {t('bookings.crewUnit', { count: se.staffAssignments?.length || 0 })}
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
                <span>{t('bookings.addFunction')}</span>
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
                          {t('bookings.crewAssignedCount', { count: activeSubEvent.staffAssignments?.length || 0 })}
                        </Badge>
                        {activeSubEvent.eventStartTime && (
                          <Badge
                            variant="outline"
                            className="text-[10px] font-semibold bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30"
                          >
                            {t('bookings.muhuratEventLabel', { time: formatTimeDisplay(activeSubEvent.eventStartTime) })}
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
                          {t('bookings.callPackUpDisplay', {
                            start: formatTimeDisplay(activeSubEvent.startTime) || activeSubEvent.startTime,
                            end: formatTimeDisplay(activeSubEvent.endTime) || activeSubEvent.endTime,
                          })}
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
                            <span>{hasExplicitMapPin(activeSubEvent.googleMapsUrl) ? t('bookings.openMap') : t('bookings.searchVenue')}</span>
                          </a>
                        )}
                      </div>
                      {activeSubEvent.crewReportingNote && (
                        <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-md px-2.5 py-1 inline-flex items-center gap-1.5 mt-1">
                          <FileText className="w-3 h-3 shrink-0" />
                          <span>
                            <strong>{t('bookings.crewNotePrivateTag')}</strong> {activeSubEvent.crewReportingNote}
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
                          <span>{t('bookings.detailsChangedBadge')}</span>
                        </Badge>
                      )}
                      {csStatus.hasCallSheet && !csStatus.detailsChanged && (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{t('bookings.callSheetSaved')}</span>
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
                        <span>{isEditingVenueSchedule ? t('bookings.closeVenueEditor') : t('bookings.editVenueTime')}</span>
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
                        <span>{isDispatchingCallSheet ? t('bookings.savingCallSheet') : t('bookings.whatsappCallSheet')}</span>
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
                            {t('bookings.editVenueHeading', { name: activeSubEvent.name })}
                          </h3>
                          <p className="text-[11px] text-muted-foreground">
                            {t('bookings.editVenueSyncHint')}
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
                                <span>{t('bookings.includeCrewNote')}</span>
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
                              <span>{t('bookings.sameVenuePrev')}</span>
                            </Button>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            {t('bookings.callTimeLabel')}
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
                            {t('bookings.packUpTimeLabel')}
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
                            {t('bookings.venueNameLabel')}
                          </label>
                          <Input
                            type="text"
                            placeholder={t('bookings.venueNamePlaceholder')}
                            value={editVenueName}
                            onChange={(e) => setEditVenueName(e.target.value)}
                            className="h-9 text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            {t('bookings.googleMapsLinkLabel')}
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
                          {showMuhuratField ? t('bookings.hideMuhuratBtn') : t('bookings.showMuhuratBtn')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowAddressNoteFields((v) => !v)}
                          className="h-7 text-[11px] px-2.5 text-primary"
                        >
                          {showAddressNoteFields
                            ? t('bookings.hideAddressNoteBtn')
                            : t('bookings.showAddressNoteBtn')}
                        </Button>
                      </div>

                      {showMuhuratField && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-muted/20 p-3 rounded-lg border">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-muted-foreground">
                              {t('bookings.muhuratTimeOptional')}
                            </label>
                            <Input
                              type="time"
                              value={editEventStartTime}
                              onChange={(e) => setEditEventStartTime(e.target.value)}
                              className="h-9 text-xs bg-background"
                            />
                          </div>
                          <div className="sm:col-span-1 lg:col-span-3 flex items-center text-[11px] text-muted-foreground">
                            {t('bookings.muhuratHelper')}
                          </div>
                        </div>
                      )}

                      {showAddressNoteFields && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/20 p-3 rounded-lg border">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-muted-foreground">
                              {t('bookings.fullAddressLabel')}
                            </label>
                            <textarea
                              rows={2}
                              placeholder={t('bookings.fullAddressPlaceholder')}
                              value={editVenueAddress}
                              onChange={(e) => setEditVenueAddress(e.target.value)}
                              className="w-full rounded-md border bg-background px-3 py-2 text-xs text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              {t('bookings.crewReportingNoteLabel')}
                            </label>
                            <textarea
                              rows={2}
                              placeholder={t('bookings.crewReportingNotePlaceholder')}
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
                          {t('common.cancel')}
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
                          <span>{t('bookings.saveVenueSchedule')}</span>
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
                        <CardTitle className="text-sm font-bold">{t('bookings.crewRosterAssignments')}</CardTitle>
                      </div>
                      <Badge variant="secondary" className="text-[10px]">
                        {t('bookings.activeCrewCount', { count: activeSubEvent.staffAssignments?.length || 0 })}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 space-y-4">
                    {(activeSubEvent.staffAssignments || []).length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                        <Users className="w-8 h-8 mx-auto text-muted-foreground/60 mb-2" />
                        <p className="text-xs font-semibold">{t('bookings.noCrewYet')}</p>
                        <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                          {t('bookings.noCrewDesc')}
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
                                        {t('bookings.freelancerBadge')}
                                      </Badge>
                                    ) : (
                                      <Badge variant="secondary" className="text-[9px] px-1.5 py-0">
                                        {t('bookings.inHouseBadge')}
                                      </Badge>
                                    )}
                                    {assignment.payoutStatus === 'PAID' && (
                                      <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                        {t('common.status.paid')}
                                      </Badge>
                                    )}
                                    {assignment.payoutStatus === 'ELIGIBLE_FOR_PAYMENT' && (
                                      <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                        {t('bookings.payoutUnlockedBadge')}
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
                                        {t('bookings.payoutInline', {
                                          amount: `₹${Number(assignment.payoutAmount).toLocaleString('en-IN')}`,
                                        })}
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
                                        toast.success(t('bookings.toastMagicLinkCopied'));
                                      }
                                    }}
                                    className="h-7 px-2 text-[10px] text-primary gap-1"
                                    title={t('bookings.copyMagicLink')}
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>{t('bookings.magicLinkBtn')}</span>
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
                            {t('bookings.assignCrewHeading')}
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
                              {t('bookings.inHouseStaff')}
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
                              {t('bookings.projectFreelancer')}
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
                                title={t('bookings.editBankUpi')}
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{t('bookings.editBankUpi')}</span>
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
                            <span>{t('bookings.addProjectFreelancer')}</span>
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
                              <option value="">{t('bookings.selectInHousePlaceholder')}</option>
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
                                  ? t('bookings.noFreelancersPlaceholder')
                                  : t('bookings.selectFreelancerPlaceholder')}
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
                            placeholder={crewMemberType === 'FREELANCE' ? t('bookings.agreedRateInput') : t('bookings.payoutBonusInput')}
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
                          placeholder={t('bookings.reportingNotePlaceholder')}
                          className="h-8 text-xs"
                        />
                        <Input
                          value={expectedGearList}
                          onChange={(e) => setExpectedGearList(e.target.value)}
                          placeholder={t('bookings.byogInputPlaceholder')}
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
                          {crewMemberType === 'FREELANCE'
                            ? t('bookings.confirmFreelancerAssignment', { name: activeSubEvent.name })
                            : t('bookings.confirmStaffAssignment', { name: activeSubEvent.name })}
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
                <span className="text-xs font-semibold text-muted-foreground mr-1">{t('bookings.functionLabel')}</span>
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
                      {t('bookings.gearUnit', { count: se.shootGearAllocations?.length || 0 })}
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
                        <CardTitle className="text-sm font-bold">{t('bookings.equipmentGearTitle')}</CardTitle>
                      </div>
                      <Badge variant="secondary" className="text-[10px]">
                        {t('bookings.reservedCount', { count: activeSubEvent.shootGearAllocations?.length || 0 })}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 space-y-4">
                    {(activeSubEvent.shootGearAllocations || []).length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                        <Camera className="w-8 h-8 mx-auto text-muted-foreground/60 mb-2" />
                        <p className="text-xs font-semibold">{t('bookings.noGearReserved')}</p>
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
                        <option value="">{t('bookings.selectEquipment')}</option>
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
                        {t('bookings.reserveGearFor', { name: activeSubEvent.name })}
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
                        <CardTitle className="text-sm font-bold">{t('bookings.vehicleFleetTitle')}</CardTitle>
                      </div>
                      <Badge variant="secondary" className="text-[10px]">
                        {t('bookings.dispatchedCount', { count: activeSubEvent.vehicleBookings?.length || 0 })}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 space-y-4">
                    {(activeSubEvent.vehicleBookings || []).map((vb: any) => (
                      <div key={vb.id} className="flex items-center justify-between p-3 rounded-lg border bg-muted/20 gap-3">
                        <div>
                          <p className="text-xs font-bold text-foreground">{vb.vehicle?.plateNumber} ({vb.vehicle?.makeModel})</p>
                          <p className="text-[10px] text-muted-foreground">
                            {t('bookings.driverPrefix', { name: vb.driverName || t('bookings.studioDriver') })}
                          </p>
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
                        <option value="">{t('bookings.selectStudioVehicle')}</option>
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
                        {t('bookings.dispatchVehicleTo', { name: activeSubEvent.name })}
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
                      <CardTitle className="text-sm font-bold">{t('bookings.shootWrapTitle')}</CardTitle>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {t('bookings.wrappedCount', {
                        done: subEvents.filter((s: any) => s.shootStatus === 'COMPLETED').length,
                        total: subEvents.length,
                      })}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs">
                    {t('bookings.shootWrapDesc')}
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
                              {t('bookings.wrappedBadge', {
                                time: se.completedAt ? formatDate(se.completedAt, 'hh:mm a') : '',
                              })}
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="text-[10px]">{t('bookings.scheduledBadge')}</Badge>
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
                          {t('bookings.markCompleted')}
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
                      <CardTitle className="text-sm font-bold">{t('bookings.rawMediaTitle')}</CardTitle>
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
                        ? t('bookings.verifiedUnlockedBadge')
                        : booking.rawDataStatus === 'BACKED_UP'
                        ? t('bookings.backedUpBadge')
                        : booking.rawDataStatus}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs">
                    {t('bookings.rawMediaDesc')}
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-4 space-y-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">{t('bookings.primarySsdLabel')}</Label>
                    <Input
                      value={primaryStoragePath}
                      onChange={(e) => setPrimaryStoragePath(e.target.value)}
                      placeholder="e.g. NAS_02/Weddings/2026/Patel_Wedding/RAW"
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2 space-y-1.5">
                      <Label className="text-xs font-semibold">{t('bookings.secondaryCloudLabel')}</Label>
                      <Input
                        value={backupStoragePath}
                        onChange={(e) => setBackupStoragePath(e.target.value)}
                        placeholder="e.g. LaCie 4TB #04 + Google Drive"
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">{t('bookings.totalSizeGbLabel')}</Label>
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
                    <Label className="text-xs font-semibold">{t('bookings.cardNotesLabel')}</Label>
                    <Input
                      value={rawDataNotesInput}
                      onChange={(e) => setRawDataNotesInput(e.target.value)}
                      placeholder="e.g. 4x CFexpress + 2x SD cards dumped & checksum verified"
                      className="h-9 text-xs"
                    />
                  </div>

                  {booking.rawDataBackedUpAt && (
                    <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300">
                      {t('bookings.verifiedOnLabel', { date: formatDate(booking.rawDataBackedUpAt, 'dd MMM yyyy, hh:mm a') })}
                      {booking.rawDataNotes && <div className="text-[11px] mt-0.5 font-mono">{booking.rawDataNotes}</div>}
                    </div>
                  )}

                  {booking.dataIngestionJobs && booking.dataIngestionJobs.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {t('bookings.recentIngestionRecords')}
                      </p>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {booking.dataIngestionJobs.map((job: any) => (
                          <div
                            key={job.id}
                            className="p-2 rounded-md border bg-muted/20 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="font-mono truncate text-foreground">
                                {job.primaryStoragePath || t('bookings.recordedRawDump')}
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                {job.totalSizeGb ? `${job.totalSizeGb} GB • ` : ''}
                                {job.receivedBy?.name ? t('bookings.verifiedByLabel', { name: job.receivedBy.name }) : t('bookings.ingestionDesk')}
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
                        ? t('bookings.verifyingUnlockBtn')
                        : t('bookings.verifyUnlockBtn')}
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
                    <CardTitle className="text-sm font-bold">{t('bookings.selectionByosTitle')}</CardTitle>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {byosConfig.isConfigured ? (
                      <Badge
                        variant="outline"
                        className="text-[11px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1"
                      >
                        <Cloud className="w-3 h-3" />
                        <span>{t('bookings.byosPrefix', { provider: byosConfig.provider?.replace(/_/g, ' ') || '' })}</span>
                      </Badge>
                    ) : (
                      <Link
                        href="/settings/storage"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                      >
                        <Settings className="w-3 h-3" />
                        <span>{t('bookings.connectByosStorage')}</span>
                      </Link>
                    )}

                    <Link
                      href="/operations/selections"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground px-2 py-1 rounded-md border"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>{t('bookings.advancedBoard')}</span>
                    </Link>
                  </div>
                </div>
                <CardDescription className="text-xs">
                  {t('bookings.selectionByosDesc')}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                {!byosConfig.isConfigured && (
                  <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        {t('bookings.byosNotConnectedTitle')}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {t('bookings.byosNotConnectedDesc')}
                      </p>
                    </div>
                    <Link href="/settings/storage">
                      <Button size="sm" variant="outline" className="text-xs h-8 gap-1.5 border-amber-500/40 shrink-0">
                        <Settings className="w-3.5 h-3.5" />
                        <span>{t('bookings.configureStorage')}</span>
                      </Button>
                    </Link>
                  </div>
                )}

                {booking.clientSelections && booking.clientSelections.length > 0 ? (
                  booking.clientSelections.map((sel: any) => {
                    const photoCount = getSelectionPhotoCount(sel);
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
                              <span>
                                {photoCount === 1
                                  ? t('bookings.photoUploadedSingle')
                                  : t('bookings.photosUploadedCount', { count: photoCount })}
                              </span>
                              {sel.pinCode && (
                                <span className="font-mono font-semibold text-foreground">
                                  {t('bookings.pinPrefix', { pin: sel.pinCode })}
                                </span>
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
                                  <span>{t('bookings.uploadFolderByos')}</span>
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
                                toast.success(t('bookings.toastProofingLinkCopied'));
                              }
                            }}
                            className="text-xs h-8 gap-1.5"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{t('bookings.copyClientLink')}</span>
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
                            <span>{t('bookings.shareOnWhatsapp')}</span>
                          </a>

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => router.push(`/gallery/selection/${sel.id}`)}
                            className="text-xs h-8 gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{t('bookings.openGallery')}</span>
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isUpdatingMilestone}
                            onClick={() => handleUpdateMilestone('ADVANCE_SELECTION')}
                            className="text-xs h-8 gap-1.5"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{t('bookings.markShared')}</span>
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isUpdatingMilestone}
                            onClick={() => handleUpdateMilestone('COMPLETE_SELECTION')}
                            className="text-xs h-8 gap-1.5 border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{t('bookings.markSelectionCompleted')}</span>
                          </Button>
                        </div>

                        <DriveFolderAccessControls
                          selectionId={sel.id}
                          allowDownloads={Boolean(sel.allowDownloads)}
                          driveOriginalsFolderId={sel.driveOriginalsFolderId}
                          drivePreviewFolderId={sel.drivePreviewFolderId}
                          driveOriginalsShared={Boolean(sel.driveOriginalsShared)}
                          drivePreviewShared={Boolean(sel.drivePreviewShared)}
                          isStoragePurged={Boolean(sel.isStoragePurged)}
                        />

                        <FaceSearchControls
                          selectionId={sel.id}
                          selectionTitle={sel.title}
                          guestPortalKey={tenantSlug || ''}
                        />
                      </div>
                    );
                  })
                ) : (
                  <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-xl space-y-3">
                    <p>{t('bookings.noSelectionBoards')}</p>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <span className="text-[11px] font-medium text-muted-foreground mr-1">
                        {t('bookings.boardDeadlinePresetLabel')}:
                      </span>
                      {(
                        [
                          { id: 'NONE', label: t('bookings.deadlineNone') },
                          { id: '7', label: t('bookings.deadline7d') },
                          { id: '14', label: t('bookings.deadline14d') },
                          { id: '30', label: t('bookings.deadline30d') },
                        ] as const
                      ).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setBoardDeadlinePreset(preset.id)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                            boardDeadlinePreset === preset.id
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-background hover:bg-muted border-border'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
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
                        <span>{t('bookings.createSelectionBoard')}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => router.push('/operations/selections')}
                        className="text-xs h-8"
                      >
                        {t('bookings.openSelectionDesk')}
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
                      <CardTitle className="text-sm font-bold">{t('bookings.photoRetouchingTitle')}</CardTitle>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {booking.photoPostProdStatus || 'NOT_STARTED'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {t('bookings.photoRetouchingDesc')}
                  </p>
                  <div className="flex items-center gap-2 pt-2">
                    <Button
                      size="sm"
                      disabled={isUpdatingMilestone}
                      onClick={() => handleUpdateMilestone('START_PHOTO_POST_PROD')}
                      className="text-xs h-8 font-semibold gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                    >
                      <Play className="w-3 h-3" />
                      {t('bookings.startRetouching')}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isUpdatingMilestone}
                      onClick={() => handleUpdateMilestone('READY_PHOTO_REVIEW')}
                      className="text-xs h-8 font-semibold gap-1"
                    >
                      <Check className="w-3 h-3" />
                      {t('bookings.markReadyReview')}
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
                      <CardTitle className="text-sm font-bold">{t('bookings.videoEditingTitle')}</CardTitle>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {booking.videoPostProdStatus || 'NOT_STARTED'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {t('bookings.videoEditingDesc')}
                  </p>
                  <div className="flex items-center gap-2 pt-2">
                    <Button
                      size="sm"
                      disabled={isUpdatingMilestone}
                      onClick={() => handleUpdateMilestone('START_VIDEO_POST_PROD')}
                      className="text-xs h-8 font-semibold gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                    >
                      <Play className="w-3 h-3" />
                      {t('bookings.startVideoEditing')}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isUpdatingMilestone}
                      onClick={() => handleUpdateMilestone('READY_VIDEO_REVIEW')}
                      className="text-xs h-8 font-semibold gap-1"
                    >
                      <Check className="w-3 h-3" />
                      {t('bookings.markReadyReview')}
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
                          {t('bookings.albumProjectLabel', { title: albumProject.title })}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {albumProject.status}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {t('bookings.spreadsPages', { count: albumProject._count?.pages ?? albumProject.totalSheets ?? 0 })}
                        {albumProject.editor?.name ? ` ${t('bookings.designerPrefix', { name: albumProject.editor.name })}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {customer.portalAccessCode && (
                      <Link href={`/portal/${customer.portalAccessCode}/album/${albumProject.id}`}>
                        <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5">
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{t('bookings.openAlbumProof')}</span>
                        </Button>
                      </Link>
                    )}
                    <Link href="/operations/post-production">
                      <Button size="sm" variant="ghost" className="h-8 text-xs gap-1">
                        <span>{t('bookings.postProdStudio')}</span>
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
                      {t('bookings.editingTasksTitle')}
                    </CardTitle>
                    <Badge variant="secondary" className="text-[10px]">
                      {workflowTasks.length === 1
                        ? t('bookings.taskSingular', { count: workflowTasks.length })
                        : t('bookings.taskPlural', { count: workflowTasks.length })}
                    </Badge>
                    {booking.postProductionJob?.status && (
                      <Badge variant="outline" className="text-[10px]">
                        {t('bookings.pipelinePrefix', { status: booking.postProductionJob.status })}
                      </Badge>
                    )}
                  </div>

                  <Link
                    href="/operations/post-production"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground px-2.5 py-1 rounded-md border"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>{t('bookings.kanbanBoardAll')}</span>
                  </Link>
                </div>
                <CardDescription className="text-xs">
                  {t('bookings.editingTasksDesc')}
                </CardDescription>
              </CardHeader>

              <CardContent className="pt-4 space-y-3">
                {workflowTasks.length === 0 ? (
                  <div className="p-6 text-center border border-dashed rounded-xl space-y-3">
                    <p className="text-xs text-muted-foreground">
                      {t('bookings.noEditingTasks')}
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
                      <span>{isInitializingTasks ? t('bookings.initializing') : t('bookings.initDefaultTasks')}</span>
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
                              {task.editorToken && task.editorTokenExpiresAt && (
                                <Badge
                                  variant="outline"
                                  className={
                                    task.isEditorTokenExpired
                                      ? 'text-[9px] border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                      : 'text-[9px] border-border/60 text-muted-foreground'
                                  }
                                >
                                  {task.isEditorTokenExpired
                                    ? t('bookings.linkExpiredBadge')
                                    : t('bookings.linkExpiresOn', {
                                        date: formatDate(task.editorTokenExpiresAt, 'dd MMM'),
                                      })}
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
                                  {t(st.key)}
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
                              <option value="">{t('bookings.unassignedEditor')}</option>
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
                                      toast.success(t('bookings.toastEditorLinkCopied'));
                                    }
                                  }}
                                  className="h-8 text-[11px] px-2.5 gap-1"
                                  title="Copy /portal/editor/[token] link"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>{t('bookings.magicLinkBtn')}</span>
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
                                  title={t('bookings.sendViaWhatsapp')}
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>{t('common.whatsapp')}</span>
                                </a>

                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={isTaskUpdating}
                                  onClick={() => handleRotateEditorToken(task.id)}
                                  className="h-8 text-[11px] px-2 gap-1"
                                  title={t('bookings.regenerateLinkBtn')}
                                >
                                  <RotateCw className="w-3 h-3" />
                                  <span>{t('bookings.regenerateLinkBtn')}</span>
                                </Button>

                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={isTaskUpdating}
                                  onClick={() => handleRevokeEditorToken(task.id)}
                                  className="h-8 text-[11px] px-2 gap-1 text-rose-600 hover:text-rose-700 border-rose-500/30 hover:bg-rose-500/10"
                                  title={t('bookings.revokeLinkBtn')}
                                >
                                  <Link2Off className="w-3 h-3" />
                                  <span>{t('bookings.revokeLinkBtn')}</span>
                                </Button>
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
                                <span>{t('bookings.magicLinkBtn')}</span>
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
                      <CardTitle className="text-sm font-bold">{t('bookings.albumApprovalTitle')}</CardTitle>
                    </div>
                    <Badge variant="outline" className={booking.albumClientApproved ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs' : 'text-xs'}>
                      {booking.albumClientApproved ? t('bookings.approvedBadge') : t('bookings.pendingClientReview')}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {t('bookings.albumApprovalDesc')}
                  </p>
                  <Button
                    size="sm"
                    disabled={isUpdatingMilestone}
                    onClick={() => handleUpdateMilestone('APPROVE_ALBUM', approvalNotesInput || undefined)}
                    className="w-full text-xs h-9 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('bookings.approveAlbumBtn')}
                  </Button>
                </CardContent>
              </Card>

              <Card className="shadow-xs">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Film className="w-4 h-4 text-primary" />
                      <CardTitle className="text-sm font-bold">{t('bookings.videoApprovalTitle')}</CardTitle>
                    </div>
                    <Badge variant="outline" className={booking.videoClientApproved ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs' : 'text-xs'}>
                      {booking.videoClientApproved ? t('bookings.approvedBadge') : t('bookings.pendingClientReview')}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {t('bookings.videoApprovalDesc')}
                  </p>
                  <Button
                    size="sm"
                    disabled={isUpdatingMilestone}
                    onClick={() => handleUpdateMilestone('APPROVE_VIDEO', approvalNotesInput || undefined)}
                    className="w-full text-xs h-9 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('bookings.approveVideoBtn')}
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
                    <CardTitle className="text-sm font-bold">{t('bookings.finalHandoverTitle')}</CardTitle>
                  </div>
                  <Badge variant="outline" className={booking.deliverableStatus === 'DELIVERED' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs' : 'text-xs'}>
                    {booking.deliverableStatus === 'DELIVERED' ? t('bookings.deliveredBadge') : t('bookings.pendingDeliveryBadge')}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">{t('bookings.deliveryMediumLabel')}</Label>
                    <Input
                      value={handoverMedium}
                      onChange={(e) => setHandoverMedium(e.target.value)}
                      placeholder="e.g. Master Pen Drive (64GB) + High-Res Cloud Drive"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">{t('bookings.deliveryNotesLabel')}</Label>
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
                    {t('bookings.handedOverOnLabel', { date: formatDate(booking.deliveredAt, 'dd MMM yyyy, hh:mm a') })}
                    {booking.deliverableNotes && <div className="text-[11px] mt-0.5 font-mono">{booking.deliverableNotes}</div>}
                  </div>
                )}

                {balanceDue > 0 && booking.deliverableStatus !== 'DELIVERED' && (
                  <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        {t('bookings.unpaidBalanceBanner', { amount: `₹${balanceDue.toLocaleString('en-IN')}` })}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setIsPaymentModalOpen(true)}
                      className="h-7 text-[11px] border-amber-500/40 shrink-0"
                    >
                      {t('bookings.collectBalanceFirst')}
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
                  {t('bookings.markDeliveredCompleteBtn')}
                </Button>
              </CardContent>
            </Card>

            {/* Journey Tracker Component */}
            <div className="bg-card border rounded-2xl p-6 shadow-2xs">
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4">
                {t('bookings.liveJourneyTimeline')}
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
                {t('bookings.prodJourneyStatus')}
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
              <span>{editingFreelancerId ? t('bookings.editFreelancerTitle') : t('bookings.addFreelancerTitle')}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('bookings.freelancerModalDesc')}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateProjectFreelancer} className="space-y-3 pt-1 max-h-[75vh] overflow-y-auto pr-1">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">{t('bookings.fullNameStar')}</Label>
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
                <Label className="text-xs font-semibold">{t('bookings.mobileNumberStar')}</Label>
                <Input
                  value={newFreePhone}
                  onChange={(e) => setNewFreePhone(e.target.value)}
                  placeholder="+91 98220 12345"
                  className="h-9 text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.whatsappNumber')}</Label>
                <Input
                  value={newFreeWhatsapp}
                  onChange={(e) => setNewFreeWhatsapp(e.target.value)}
                  placeholder={t('bookings.sameAsMobilePlaceholder')}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.specialtyStar')}</Label>
                <Input
                  value={newFreeSpecialty}
                  onChange={(e) => setNewFreeSpecialty(e.target.value)}
                  placeholder="e.g. Drone Pilot / Candid"
                  className="h-9 text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.defaultDayRate')}</Label>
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
                    {t('bookings.bankUpiOptionalPayouts')}
                  </span>
                  <span className="text-[11px] text-primary font-medium">
                    {showFreelancerBankFields ? t('bookings.hideLabel') : t('bookings.addEditLabel')}
                  </span>
                </button>

                {showFreelancerBankFields && (
                  <div className="space-y-2.5 pt-1 border-t border-border/60">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">{t('bookings.upiIdLabel')}</Label>
                        <Input
                          value={newFreeUpi}
                          onChange={(e) => setNewFreeUpi(e.target.value)}
                          placeholder="e.g. vikram@okaxis"
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">{t('bookings.panNumberLabel')}</Label>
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
                        <Label className="text-[11px] font-medium">{t('bookings.accountHolderLabel')}</Label>
                        <Input
                          value={newFreeAccHolder}
                          onChange={(e) => setNewFreeAccHolder(e.target.value)}
                          placeholder={t('bookings.accountHolderLabel')}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">{t('bookings.bankNameLabel')}</Label>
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
                        <Label className="text-[11px] font-medium">{t('bookings.accountNumberLabel')}</Label>
                        <Input
                          value={newFreeAccNum}
                          onChange={(e) => setNewFreeAccNum(e.target.value)}
                          placeholder={t('bookings.accountNumberLabel')}
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">{t('bookings.ifscCodeLabel')}</Label>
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
                  {t('bookings.bankHiddenRbacNotice')}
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
                {t('common.cancel')}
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
                    ? t('common.saving')
                    : editingFreelancerId
                    ? t('bookings.updateFreelancer')
                    : t('bookings.saveSelectFreelancer')}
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
              <span>{t('bookings.unpaidBalanceModalTitle')}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('bookings.unpaidBalanceModalDesc', { amount: `₹${balanceDue.toLocaleString('en-IN')}` })}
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
              {t('common.cancel')}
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
              <span>{t('bookings.recordPayment')}</span>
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
              <span>{t('bookings.deliverOnCreditComplete')}</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

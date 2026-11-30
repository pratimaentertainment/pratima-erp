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
  assignCrewToSubEvent,
  removeCrewFromSubEvent,
  assignGearToSubEvent,
  removeGearFromSubEvent,
  markSubEventShootCompletedAction,
  updateBookingMilestoneAction,
} from '@/actions/dispatch.actions';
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
    availableGear: AvailableEquipmentItem[];
    availableVehicles?: AvailableVehicleItem[];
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

export function BookingCommandCenterClient({ initialData }: BookingCommandCenterClientProps) {
  const router = useRouter();
  const { booking, availableCrew, availableGear, availableVehicles = [], financialSummary } = initialData;

  const subEvents = booking.subEvents || [];
  const [activeTab, setActiveTab] = React.useState<string>('crew');
  const [selectedSubEventId, setSelectedSubEventId] = React.useState<string>(
    subEvents.length > 0 ? subEvents[0].id : ''
  );
  const [isUpdatingMilestone, setIsUpdatingMilestone] = React.useState<boolean>(false);
  const [rawDataNotesInput, setRawDataNotesInput] = React.useState<string>(booking.rawDataNotes || '');
  const [approvalNotesInput, setApprovalNotesInput] = React.useState<string>(booking.approvalNotes || '');
  const [handoverMedium, setHandoverMedium] = React.useState<string>('Master Pen Drive (64GB) + Cloud Drive');
  const [handoverNotes, setHandoverNotes] = React.useState<string>(booking.deliverableNotes || '');

  // Active SubEvent for workbench
  const activeSubEvent = subEvents.find((s: any) => s.id === selectedSubEventId) || subEvents[0] || null;

  // Crew Assignment Form State per subEvent
  const [selectedCrewId, setSelectedCrewId] = React.useState<string>('');
  const [selectedRole, setSelectedRole] = React.useState<string>('LEAD_PHOTOGRAPHER');
  const [payoutAmount, setPayoutAmount] = React.useState<string>('');
  const [crewNotes, setCrewNotes] = React.useState<string>('');
  const [isAssigningCrew, setIsAssigningCrew] = React.useState<boolean>(false);
  const [deletingCrewId, setDeletingCrewId] = React.useState<string | null>(null);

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

  // Crew Allocation Handlers
  const handleAssignCrew = async (subEventId: string) => {
    if (!selectedCrewId) {
      toast.error('Please select a crew member.');
      return;
    }

    setIsAssigningCrew(true);
    try {
      const res = await assignCrewToSubEvent(
        subEventId,
        selectedCrewId,
        selectedRole,
        payoutAmount ? parseFloat(payoutAmount) : null,
        crewNotes ? crewNotes.trim() : null
      );

      if (res.success) {
        toast.success(res.message || 'Crew member assigned successfully.');
        setSelectedCrewId('');
        setPayoutAmount('');
        setCrewNotes('');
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

  const handleRemoveCrew = async (assignmentId: string) => {
    setDeletingCrewId(assignmentId);
    try {
      const res = await removeCrewFromSubEvent(assignmentId);
      if (res.success) {
        toast.success(res.message);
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

  // WhatsApp Call Sheet Generator
  const handleDispatchCallSheet = (subEvent: any) => {
    const crewText = (subEvent.staffAssignments || [])
      .map(
        (sa: any) =>
          `• *${sa.user?.name || sa.freelancer?.name || 'Staff'}* (${sa.role.replace(/_/g, ' ')}) - 📞 ${sa.user?.phone || sa.freelancer?.phone || 'N/A'}`
      )
      .join('\n');

    const gearText = (subEvent.shootGearAllocations || [])
      .map(
        (ga: any) =>
          `• [${ga.equipment?.category}] ${ga.equipment?.name} (${ga.equipment?.serialNumber || ga.equipment?.assetTag || 'ID'})`
      )
      .join('\n');

    const vehicleText = (subEvent.vehicleBookings || [])
      .map(
        (vb: any) =>
          `• *${vb.vehicle?.plateNumber}* (${vb.vehicle?.makeModel}) - 🚗 Driver: ${vb.driverName || vb.vehicle?.driverName || 'Studio Driver'} (📞 ${vb.driverPhone || vb.vehicle?.driverPhone || 'N/A'})`
      )
      .join('\n');

    const callSheet = `🎬 *OFFICIAL SHOOT CALL SHEET • FRAMIQ*
━━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 *Event:* ${booking.title} (#${booking.bookingNumber})
✨ *Function:* ${subEvent.name}
📅 *Date:* ${formatDate(subEvent.eventDate, 'dd MMMM yyyy')}
⏰ *Call Time:* ${subEvent.startTime} - ${subEvent.endTime}
📍 *Venue:* ${subEvent.locationVenue || booking.location || 'Studio Location'}
👤 *Client:* ${customerName} (📞 ${customer.phone || 'N/A'})

👥 *ASSIGNED CREW ROSTER:*
${crewText || '• No crew assigned yet.'}

🎒 *RESERVED GEAR KIT:*
${gearText || '• Standard basic camera kit.'}

🚗 *LOGISTICS & TRANSPORT FLEET:*
${vehicleText || '• Self / Studio transit.'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━
_Please report 30 minutes prior to call time in official studio attire._`;

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(callSheet);
      toast.success('Call Sheet copied to clipboard! Ready to paste into WhatsApp crew group.');
    }

    const encoded = encodeURIComponent(callSheet);
    window.open(`https://wa.me/?text=${encoded}`, '_blank');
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
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push('/operations/bookings')}
                className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                title="Back to Bookings Registry"
              >
                <ArrowLeft className="w-4 h-4" />
              </Button>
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

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pl-10">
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

        {/* Dynamic Command Center 7-Stage Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <div className="border-b pb-2">
            <TabsList className="bg-muted/70 p-1.5 rounded-xl h-auto flex flex-wrap gap-1">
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
                    onClick={() => setSelectedSubEventId(se.id)}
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

            {activeSubEvent && (
              <div className="space-y-6">
                {/* Function Header Banner */}
                <div className="rounded-xl border bg-card p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-bold font-heading text-foreground">{activeSubEvent.name}</h2>
                      <Badge variant="outline" className="text-[10px] font-semibold">
                        {activeSubEvent.staffAssignments?.length || 0} Crew Assigned
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5 font-medium text-foreground">
                        <Calendar className="w-3.5 h-3.5 text-primary" />
                        {formatDate(activeSubEvent.eventDate, 'EEEE, dd MMMM yyyy')}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                        {activeSubEvent.startTime} to {activeSubEvent.endTime}
                      </span>
                      {activeSubEvent.locationVenue && (
                        <span className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                          {activeSubEvent.locationVenue}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDispatchCallSheet(activeSubEvent)}
                      className="text-xs h-8 gap-1.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20 font-semibold"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>WhatsApp Call Sheet</span>
                    </Button>
                  </div>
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
                        {activeSubEvent.staffAssignments?.length || 0} Active Staff
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 space-y-4">
                    {(activeSubEvent.staffAssignments || []).length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                        <Users className="w-8 h-8 mx-auto text-muted-foreground/60 mb-2" />
                        <p className="text-xs font-semibold">No crew members assigned yet</p>
                        <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                          Assign lead photographers, cinematographers, and drone pilots below.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(activeSubEvent.staffAssignments || []).map((assignment: any) => {
                          const isDeleting = deletingCrewId === assignment.id;
                          const person = assignment.user || assignment.freelancer;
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
                                  <div className="flex items-center gap-2">
                                    <p className="text-xs font-bold text-foreground truncate">
                                      {person?.name || 'Staff Member'}
                                    </p>
                                    <Badge variant="outline" className="text-[9px] font-bold px-1.5 py-0 border-primary/30 text-primary">
                                      {assignment.role.replace(/_/g, ' ')}
                                    </Badge>
                                    {assignment.freelancerId && (
                                      <Badge variant="secondary" className="text-[9px] px-1 py-0">
                                        Freelancer
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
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

                    {/* Inline Crew Assignment Form */}
                    <div className="p-4 border-t bg-muted/10 space-y-3">
                      <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                        + Assign Crew Member
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <div className="sm:col-span-5">
                          <select
                            value={selectedCrewId}
                            onChange={(e) => setSelectedCrewId(e.target.value)}
                            className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground"
                          >
                            <option value="">Select Staff / Freelancer...</option>
                            {availableCrew.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} {c.designation ? `(${c.designation})` : ''}
                              </option>
                            ))}
                          </select>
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
                            placeholder="Payout (₹)"
                            value={payoutAmount}
                            onChange={(e) => setPayoutAmount(e.target.value)}
                            className="w-full text-xs h-9 px-2 rounded-md border bg-background text-foreground"
                          />
                        </div>
                      </div>

                      <Button
                        size="sm"
                        disabled={isAssigningCrew || !selectedCrewId}
                        onClick={() => handleAssignCrew(activeSubEvent.id)}
                        className="w-full text-xs h-8 font-semibold gap-1.5"
                      >
                        {isAssigningCrew ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>Confirm Crew Assignment to {activeSubEvent.name}</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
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

              {/* Card 2: Overall Raw Data Backup & Offload */}
              <Card className="shadow-xs">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-primary" />
                      <CardTitle className="text-sm font-bold">2. Raw Footage Dump & Backup</CardTitle>
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        booking.rawDataStatus === 'BACKED_UP' || booking.rawDataStatus === 'VERIFIED'
                          ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs'
                          : 'bg-amber-500/10 text-amber-600 border-amber-500/30 text-xs'
                      }
                    >
                      {booking.rawDataStatus === 'BACKED_UP' ? '✓ Backed Up' : booking.rawDataStatus}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Card offload, SSD dump, and cloud drive backup confirmation.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Storage Location Notes / SSD Tag</Label>
                    <Input
                      value={rawDataNotesInput}
                      onChange={(e) => setRawDataNotesInput(e.target.value)}
                      placeholder="e.g. Master SSD #04 (LaCie 4TB) + Google Drive /2026/Raw/PatelWedding"
                      className="h-9 text-xs"
                    />
                  </div>

                  {booking.rawDataBackedUpAt && (
                    <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300">
                      Backed up on: {formatDate(booking.rawDataBackedUpAt, 'dd MMM yyyy, hh:mm a')}
                      {booking.rawDataNotes && <div className="text-[11px] mt-0.5 font-mono">Location: {booking.rawDataNotes}</div>}
                    </div>
                  )}

                  <Button
                    size="sm"
                    disabled={isUpdatingMilestone}
                    onClick={() => handleUpdateMilestone('CONFIRM_RAW_BACKUP', rawDataNotesInput.trim() || undefined)}
                    className="w-full text-xs h-9 font-semibold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>Confirm Raw Data Backed Up & Advance to Selection</span>
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 4: PHOTO SELECTION */}
          <TabsContent value="selection" className="space-y-6 focus-visible:outline-none">
            <Card className="shadow-xs">
              <CardHeader className="pb-3 border-b">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-primary" />
                    <CardTitle className="text-sm font-bold">Client Photo Selection Proofing (Stage 4.4)</CardTitle>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    {booking.clientSelections?.[0]?.status || 'DRAFT'}
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  Curate and monitor photo shortlisting with client PIN proofing.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                {booking.clientSelections && booking.clientSelections.length > 0 ? (
                  booking.clientSelections.map((sel: any) => (
                    <div key={sel.id} className="p-4 rounded-xl border bg-background space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold text-foreground">{sel.title}</h4>
                          <p className="text-[11px] text-muted-foreground">{sel.instructions || 'Photo selection board'}</p>
                        </div>
                        <Badge variant="secondary" className="text-xs font-mono">{sel.status}</Badge>
                      </div>

                      <div className="flex items-center gap-2 pt-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => router.push(`/gallery/selection/${sel.id}`)}
                          className="text-xs h-8 gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Proofing Gallery</span>
                        </Button>

                        <Button
                          size="sm"
                          disabled={isUpdatingMilestone}
                          onClick={() => handleUpdateMilestone('ADVANCE_SELECTION')}
                          className="text-xs h-8 gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Share Gallery & Advance Status</span>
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
                  ))
                ) : (
                  <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-xl space-y-2">
                    <p>No selection boards found for this booking.</p>
                    <Button
                      size="sm"
                      onClick={() => router.push('/operations/selections')}
                      className="text-xs h-8"
                    >
                      Go to Selection Desk
                    </Button>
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
                      <CardTitle className="text-sm font-bold">Photo Retouching & Album Design</CardTitle>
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
                      <CardTitle className="text-sm font-bold">Cinematic Video & Teaser Editing</CardTitle>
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

                <Button
                  size="sm"
                  disabled={isUpdatingMilestone}
                  onClick={() => handleUpdateMilestone('DELIVER_FINAL', handoverNotes.trim() || undefined, handoverMedium.trim() || undefined)}
                  className="text-xs h-9 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  Mark Final Deliverable Handed Over (Journey: DELIVERED)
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
    </div>
  );
}

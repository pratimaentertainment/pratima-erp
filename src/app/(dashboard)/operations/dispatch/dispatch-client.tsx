'use client';

import * as React from 'react';
import { useState, useTransition, useMemo } from 'react';
import { toast } from 'sonner';
import { formatDate } from '@/lib/date';
import {
  Calendar,
  MapPin,
  Users,
  CheckCircle2,
  Clock,
  Plus,
  Search,
  Wrench,
  Camera,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  RefreshCw,
  Phone,
  IndianRupee,
  SlidersHorizontal,
  Package,
  Layers,
  AlertCircle,
  MessageCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  assignTeamMemberAndNotifyAction,
  sendEventRemindersAction,
  createEquipmentAction,
  updateEquipmentStatusAction,
} from '@/actions/dispatch.actions';
import { EquipmentCategory, AssetStatus } from '@prisma/client';
import { useTranslation } from '@/providers/i18n-context';

const ROLE_PRESETS = [
  'Lead Photographer',
  'Candid Photographer',
  'Traditional Photographer',
  'Cinematographer',
  'Traditional Videographer',
  'Drone Pilot',
  'Lighting Technician',
  'Production Assistant',
  'Sound Engineer',
  'Live Stream Specialist',
  'Editor / DIT',
];

interface DispatchClientProps {
  initialEvents: any[];
  initialInventory: any[];
  teamMembers: any[];
}

export function DispatchClient({
  initialEvents = [],
  initialInventory = [],
  teamMembers = [],
}: DispatchClientProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'events' | 'inventory'>('events');

  const trBookingStatus = (status: string) => {
    const allowed = ['CONFIRMED', 'TENTATIVE', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
    return allowed.includes(status)
      ? t(`customers.bookingStatuses.${status}` as Parameters<typeof t>[0])
      : status;
  };

  const trEquipCategory = (cat: string) => {
    const allowed = ['CAMERA', 'LENS', 'LIGHTING', 'DRONE', 'AUDIO', 'ACCESSORY'];
    return allowed.includes(cat)
      ? t(`dispatch.equipmentCategories.${cat}` as Parameters<typeof t>[0])
      : cat;
  };

  const trAssetStatus = (stat: string) => {
    const allowed = ['AVAILABLE', 'IN_USE', 'MAINTENANCE', 'RETIRED'];
    return allowed.includes(stat)
      ? t(`dispatch.assetStatuses.${stat}` as Parameters<typeof t>[0])
      : stat;
  };
  const [events, setEvents] = useState<any[]>(initialEvents);
  const [inventory, setInventory] = useState<any[]>(initialInventory);
  const [isPending, startTransition] = useTransition();

  // Event Filters
  const [eventSearch, setEventSearch] = useState('');

  // Equipment Filters
  const [inventorySearch, setInventorySearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Assign Crew Modal State
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<any | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<string>('');
  const [agreedPayment, setAgreedPayment] = useState<string>('');
  const [assignmentNotes, setAssignmentNotes] = useState<string>('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [lastWhatsAppUrl, setLastWhatsAppUrl] = useState<string | null>(null);

  // Add Equipment Modal State
  const [equipmentModalOpen, setEquipmentModalOpen] = useState(false);
  const [eqName, setEqName] = useState('');
  const [eqCategory, setEqCategory] = useState<EquipmentCategory>(EquipmentCategory.CAMERA);
  const [eqBrand, setEqBrand] = useState('');
  const [eqModel, setEqModel] = useState('');
  const [eqSerial, setEqSerial] = useState('');
  const [eqStatus, setEqStatus] = useState<AssetStatus>(AssetStatus.AVAILABLE);
  const [eqNotes, setEqNotes] = useState('');
  const [isCreatingEquipment, setIsCreatingEquipment] = useState(false);

  // Status Change State
  const [statusChangeModalOpen, setStatusChangeModalOpen] = useState(false);
  const [targetEquipment, setTargetEquipment] = useState<any | null>(null);
  const [newStatus, setNewStatus] = useState<AssetStatus>(AssetStatus.AVAILABLE);
  const [statusNote, setStatusNote] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Filtered Events
  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      const q = eventSearch.toLowerCase().trim();
      if (!q) return true;
      const titleMatch = ev.title?.toLowerCase().includes(q);
      const codeMatch = ev.bookingNumber?.toLowerCase().includes(q);
      const clientName = `${ev.customer?.firstName || ''} ${ev.customer?.lastName || ''}`.toLowerCase();
      const locationMatch = ev.location?.toLowerCase().includes(q);
      return titleMatch || codeMatch || clientName.includes(q) || locationMatch;
    });
  }, [events, eventSearch]);

  // Filtered Inventory
  const filteredInventory = useMemo(() => {
    return inventory.filter((item) => {
      const q = inventorySearch.toLowerCase().trim();
      const matchesSearch =
        !q ||
        item.name?.toLowerCase().includes(q) ||
        item.brand?.toLowerCase().includes(q) ||
        item.modelNumber?.toLowerCase().includes(q) ||
        item.serialNumber?.toLowerCase().includes(q);

      const matchesCat = categoryFilter === 'ALL' || item.category === categoryFilter;
      const matchesStat = statusFilter === 'ALL' || item.status === statusFilter;

      return matchesSearch && matchesCat && matchesStat;
    });
  }, [inventory, inventorySearch, categoryFilter, statusFilter]);

  // Inventory stats
  const inventoryStats = useMemo(() => {
    const total = inventory.length;
    const available = inventory.filter((i) => i.status === AssetStatus.AVAILABLE).length;
    const inUse = inventory.filter((i) => i.status === AssetStatus.IN_USE).length;
    const maintenance = inventory.filter((i) => i.status === AssetStatus.MAINTENANCE).length;
    return { total, available, inUse, maintenance };
  }, [inventory]);

  // Handle 24h Reminders Trigger
  const handleTriggerReminders = () => {
    startTransition(async () => {
      try {
        const res = await sendEventRemindersAction();
        if (res.success && res.data) {
          toast.success(t('dispatch.toastRemindersSuccess'), {
            description: t('dispatch.toastRemindersDesc', {
              sent: res.data.totalRemindersSent,
              events: res.data.totalRemindedEvents,
            }),
          });
        } else {
          toast.error(res.error || t('dispatch.toastRemindersFailed'));
        }
      } catch (err: any) {
        toast.error(err.message || t('dispatch.toastRemindersFailed'));
      }
    });
  };

  // Open Assign Crew Modal
  const handleOpenAssignModal = (booking: any) => {
    setSelectedBooking(booking);
    setSelectedUserId('');
    setSelectedRole('');
    setAgreedPayment('');
    setAssignmentNotes('');
    setLastWhatsAppUrl(null);
    setAssignModalOpen(true);
  };

  // Submit Assign Crew
  const handleSubmitCrewAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking || !selectedUserId || !selectedRole) {
      toast.error(t('dispatch.toastSelectMemberRole'));
      return;
    }

    setIsAssigning(true);
    try {
      const res = await assignTeamMemberAndNotifyAction({
        bookingId: selectedBooking.id,
        userId: selectedUserId,
        role: selectedRole,
        agreedPayment: agreedPayment ? Number(agreedPayment) : null,
        notes: assignmentNotes,
      });

      if (!res.success || !res.data) {
        toast.error(res.error || t('dispatch.toastAssignFailed'));
        return;
      }

      const assignmentData = res.data.assignment;
      const directUrl = res.data.directWhatsAppUrl;
      setLastWhatsAppUrl(directUrl);

      // Update local event assignments
      setEvents((prev) =>
        prev.map((ev) => {
          if (ev.id !== selectedBooking.id) return ev;
          const existing = ev.assignments || [];
          const idx = existing.findIndex(
            (a: any) => a.userId === selectedUserId && a.role === selectedRole
          );
          let nextAssignments;
          if (idx >= 0) {
            nextAssignments = [...existing];
            nextAssignments[idx] = assignmentData;
          } else {
            nextAssignments = [...existing, assignmentData];
          }
          return { ...ev, assignments: nextAssignments };
        })
      );

      toast.success(t('dispatch.toastAssignedRole', { role: selectedRole }), {
        description: res.data.notificationSent
          ? t('dispatch.toastWhatsappGenerated')
          : t('dispatch.toastWhatsappPromptDesc'),
      });

      // If direct URL available, open in a new tab if desired or leave link visible
      if (directUrl && window.confirm(t('dispatch.confirmOpenWhatsapp'))) {
        window.open(directUrl, '_blank');
      }

      setAssignModalOpen(false);
    } catch (err: any) {
      toast.error(err.message || t('dispatch.toastAssignFailed'));
    } finally {
      setIsAssigning(false);
    }
  };

  // Handle Add Equipment
  const handleCreateEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eqName.trim()) {
      toast.error(t('dispatch.toastNeedEquipName'));
      return;
    }

    setIsCreatingEquipment(true);
    try {
      const res = await createEquipmentAction({
        name: eqName,
        category: eqCategory,
        brand: eqBrand,
        modelNumber: eqModel,
        serialNumber: eqSerial,
        status: eqStatus,
        notes: eqNotes,
      });

      if (!res.success || !res.data) {
        toast.error(res.error || t('dispatch.toastEquipAddFailed'));
        return;
      }

      setInventory((prev) => [res.data, ...prev]);
      toast.success(t('dispatch.toastEquipAdded', { name: eqName }));
      setEquipmentModalOpen(false);

      // Reset form
      setEqName('');
      setEqBrand('');
      setEqModel('');
      setEqSerial('');
      setEqNotes('');
    } catch (err: any) {
      toast.error(err.message || t('dispatch.toastEquipAddFailed'));
    } finally {
      setIsCreatingEquipment(false);
    }
  };

  // Open Equipment Status Modal
  const handleOpenStatusModal = (item: any) => {
    setTargetEquipment(item);
    setNewStatus(item.status);
    setStatusNote(item.notes || '');
    setStatusChangeModalOpen(true);
  };

  // Submit Status Change
  const handleSubmitStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetEquipment) return;

    setIsUpdatingStatus(true);
    try {
      const res = await updateEquipmentStatusAction({
        equipmentId: targetEquipment.id,
        status: newStatus,
        notes: statusNote,
      });

      if (!res.success || !res.data) {
        toast.error(res.error || t('dispatch.toastEquipStatusFailed'));
        return;
      }

      setInventory((prev) =>
        prev.map((i) => (i.id === targetEquipment.id ? { ...i, status: newStatus, notes: statusNote } : i))
      );
      toast.success(t('dispatch.toastEquipStatusUpdated', { status: trAssetStatus(newStatus) }));
      setStatusChangeModalOpen(false);
    } catch (err: any) {
      toast.error(err.message || t('dispatch.toastEquipStatusFailed'));
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Format helper for Indian Rupee
  const formatINR = (amount: number | null | undefined) => {
    if (amount == null) return 'N/A';
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount);
  };

  return (
    <div className="flex-1 space-y-6 p-4 md:p-8 pt-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-3xl font-bold tracking-tight">{t('dispatch.hubTitle')}</h2>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30">
              {t('dispatch.stepBadge')}
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            {t('dispatch.hubDesc')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleTriggerReminders}
            disabled={isPending}
            className="border-emerald-600/30 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
          >
            {isPending ? (
              <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4 mr-2 text-emerald-600" />
            )}
            {t('dispatch.send24hRemindersBtn')}
          </Button>
        </div>
      </div>

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)} className="space-y-6">
        <div className="flex items-center justify-between border-b pb-2">
          <TabsList className="grid grid-cols-2 w-full max-w-md">
            <TabsTrigger value="events" className="flex items-center gap-2">
              <Calendar className="h-4 w-4" />
              {t('dispatch.tabEventDispatch', { count: events.length })}
            </TabsTrigger>
            <TabsTrigger value="inventory" className="flex items-center gap-2">
              <Package className="h-4 w-4" />
              {t('dispatch.tabEquipmentInventory', { count: inventory.length })}
            </TabsTrigger>
          </TabsList>
        </div>

        {/* TAB 1: EVENT DISPATCH & CREW ALLOCATION */}
        <TabsContent value="events" className="space-y-6">
          {/* Search bar */}
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={t('dispatch.searchEventsPlaceholder')}
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="text-xs text-muted-foreground">
              {filteredEvents.length === 1
                ? t('dispatch.showingAssignmentsSingle')
                : t('dispatch.showingAssignmentsPlural', { count: filteredEvents.length })}
            </div>
          </div>

          {/* Events Grid */}
          {filteredEvents.length === 0 ? (
            <Card className="text-center py-12">
              <CardContent className="space-y-3">
                <Calendar className="h-12 w-12 text-muted-foreground mx-auto stroke-1" />
                <h3 className="text-lg font-medium">{t('dispatch.noUpcomingEventsTitle')}</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  {t('dispatch.noUpcomingEventsDesc')}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-6 md:grid-cols-1 lg:grid-cols-2">
              {filteredEvents.map((booking) => {
                const sDate = formatDate(booking.startDate, 'dd MMM yyyy');
                const eDate = booking.endDate ? formatDate(booking.endDate, 'dd MMM yyyy') : null;
                const dateDisplay = eDate && eDate !== sDate ? `${sDate} - ${eDate}` : sDate;
                const assignments = booking.assignments || [];

                return (
                  <Card key={booking.id} className="border-border/80 shadow-xs hover:border-primary/50 transition-all">
                    <CardHeader className="pb-3 border-b bg-muted/20">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="font-mono font-medium">
                              {booking.bookingNumber}
                            </Badge>
                            <Badge
                              className={
                                booking.status === 'CONFIRMED'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                              }
                            >
                              {trBookingStatus(booking.status)}
                            </Badge>
                          </div>
                          <CardTitle className="text-lg font-bold mt-1.5">{booking.title}</CardTitle>
                          <CardDescription className="flex items-center gap-1.5 mt-0.5">
                            <Users className="h-3.5 w-3.5 text-muted-foreground" />
                            <span>
                              {booking.customer?.firstName} {booking.customer?.lastName}
                            </span>
                            {booking.customer?.phone && (
                              <span className="text-xs text-muted-foreground">
                                ({booking.customer.phone})
                              </span>
                            )}
                          </CardDescription>
                        </div>

                        <Button
                          size="sm"
                          onClick={() => handleOpenAssignModal(booking)}
                          className="shrink-0"
                        >
                          <Plus className="h-4 w-4 mr-1" />
                          {t('bookings.checklist.assignCrewBtn')}
                        </Button>
                      </div>
                    </CardHeader>

                    <CardContent className="pt-4 space-y-4">
                      {/* Meta Info */}
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <Calendar className="h-3.5 w-3.5 text-primary" />
                          <span className="font-medium text-foreground">{dateDisplay}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-muted-foreground truncate">
                          <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                          <span className="truncate text-foreground" title={booking.location || t('dispatch.locationTba')}>
                            {booking.location || t('dispatch.locationTba')}
                          </span>
                        </div>
                      </div>

                      {/* Assigned Crew List */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            {t('dispatch.assignedCrewCount', { count: assignments.length })}
                          </span>
                        </div>

                        {assignments.length === 0 ? (
                          <div className="p-3 rounded-md bg-muted/40 border border-dashed border-border text-center text-xs text-muted-foreground">
                            {t('dispatch.noCrewAssignedHint')}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {assignments.map((asg: any) => {
                              const staff = asg.user;
                              const cleanPhone = (staff?.phone || '').replace(/\D/g, '');
                              const directUrl = cleanPhone
                                ? `https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(
                                    `Hello ${staff?.name || 'Crew Member'}, event reminder for ${booking.title} on ${dateDisplay}. Role: ${asg.role}. Payout: ${formatINR(asg.agreedPayment)}.`
                                  )}`
                                : null;

                              return (
                                <div
                                  key={asg.id}
                                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg border bg-card/60 hover:bg-muted/30 transition-colors text-xs"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                                      {(staff?.name || 'C')[0]?.toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-semibold text-foreground truncate flex items-center gap-1.5">
                                        <span>{staff?.name || t('dispatch.assignedStaffFallback')}</span>
                                        {staff?.employmentType && (
                                          <span className="text-[10px] text-muted-foreground font-normal">
                                            ({staff.employmentType})
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-muted-foreground text-[11px] truncate flex items-center gap-2">
                                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                                          {asg.role}
                                        </Badge>
                                        {asg.agreedPayment != null && (
                                          <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                            {formatINR(asg.agreedPayment)}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Right Badges & WhatsApp Trigger */}
                                  <div className="flex items-center gap-2 shrink-0">
                                    {asg.notificationSent ? (
                                      <Badge
                                        variant="outline"
                                        className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 flex items-center gap-1 text-[10px] py-0.5"
                                        title={asg.notificationSentAt ? `Sent at ${formatDate(asg.notificationSentAt, 'dd MMM hh:mm a')}` : 'Notification dispatched'}
                                      >
                                        <CheckCircle2 className="h-3 w-3" />
                                        <span>{t('dispatch.whatsappSentBadge')}</span>
                                      </Badge>
                                    ) : (
                                      <Badge
                                        variant="outline"
                                        className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 flex items-center gap-1 text-[10px] py-0.5"
                                      >
                                        <Clock className="h-3 w-3" />
                                        <span>{t('common.status.pending')}</span>
                                      </Badge>
                                    )}

                                    {directUrl && (
                                      <a
                                        href={directUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={t('dispatch.openWhatsappItinerary')}
                                        className="h-7 w-7 inline-flex items-center justify-center rounded-md text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
                                      >
                                        <MessageCircle className="h-3.5 w-3.5" />
                                      </a>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: EQUIPMENT INVENTORY */}
        <TabsContent value="inventory" className="space-y-6">
          {/* Metric Stats Cards */}
          <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
            <Card>
              <CardHeader className="pb-1 pt-4 px-4">
                <CardTitle className="text-xs font-medium text-muted-foreground uppercase">
                  {t('dispatch.totalGearItems')}
                </CardTitle>
              </CardHeader>
              <CardContent className="pb-4 px-4">
                <div className="text-2xl font-bold">{inventoryStats.total}</div>
                <p className="text-[11px] text-muted-foreground">{t('dispatch.registeredInInventory')}</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1 pt-4 px-4">
                <CardTitle className="text-xs font-medium text-emerald-600 dark:text-emerald-400 uppercase">
                  {t('dispatch.availableStat')}
                </CardTitle>
              </CardHeader>
              <CardContent className="pb-4 px-4">
                <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                  {inventoryStats.available}
                </div>
                <p className="text-[11px] text-muted-foreground">{t('dispatch.readyForDispatch')}</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1 pt-4 px-4">
                <CardTitle className="text-xs font-medium text-blue-600 dark:text-blue-400 uppercase">
                  {t('dispatch.inUseOnShoot')}
                </CardTitle>
              </CardHeader>
              <CardContent className="pb-4 px-4">
                <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                  {inventoryStats.inUse}
                </div>
                <p className="text-[11px] text-muted-foreground">{t('dispatch.checkedOutToShoots')}</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1 pt-4 px-4">
                <CardTitle className="text-xs font-medium text-amber-600 dark:text-amber-400 uppercase">
                  {t('dispatch.inMaintenanceStat')}
                </CardTitle>
              </CardHeader>
              <CardContent className="pb-4 px-4">
                <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                  {inventoryStats.maintenance}
                </div>
                <p className="text-[11px] text-muted-foreground">{t('dispatch.servicingCalibration')}</p>
              </CardContent>
            </Card>
          </div>

          {/* Controls Bar */}
          <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center">
            <div className="flex flex-col sm:flex-row gap-2 flex-1 max-w-2xl">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder={t('dispatch.searchInventoryPlaceholder')}
                  value={inventorySearch}
                  onChange={(e) => setInventorySearch(e.target.value)}
                  className="pl-9"
                />
              </div>

              <Select value={categoryFilter} onValueChange={(val) => setCategoryFilter(val || 'ALL')}>
                <SelectTrigger className="w-full sm:w-44">
                  <SelectValue placeholder={t('reports.colCategory')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t('dispatch.allCategories')}</SelectItem>
                  {Object.values(EquipmentCategory).map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {trEquipCategory(cat)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={(val) => setStatusFilter(val || 'ALL')}>
                <SelectTrigger className="w-full sm:w-40">
                  <SelectValue placeholder={t('quotations.colStatus')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t('dispatch.allStatuses')}</SelectItem>
                  {Object.values(AssetStatus).map((stat) => (
                    <SelectItem key={stat} value={stat}>
                      {trAssetStatus(stat)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button onClick={() => setEquipmentModalOpen(true)} className="shrink-0">
              <Plus className="h-4 w-4 mr-1.5" />
              {t('dispatch.addEquipmentItemBtn')}
            </Button>
          </div>

          {/* Inventory Table */}
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('dispatch.colEquipmentItem')}</TableHead>
                  <TableHead>{t('reports.colCategory')}</TableHead>
                  <TableHead>{t('dispatch.colSerialNumber')}</TableHead>
                  <TableHead>{t('quotations.colStatus')}</TableHead>
                  <TableHead>{t('customers.colLocation')}</TableHead>
                  <TableHead className="text-right">{t('common.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInventory.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                      {t('dispatch.noEquipmentFound')}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredInventory.map((item) => (
                    <TableRow key={item.id} className="hover:bg-muted/30">
                      <TableCell>
                        <div className="font-semibold text-foreground">{item.name}</div>
                        {(item.brand || item.modelNumber) && (
                          <div className="text-xs text-muted-foreground">
                            {[item.brand, item.modelNumber].filter(Boolean).join(' ')}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {trEquipCategory(item.category)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {item.serialNumber ? (
                          <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded-sm border">
                            {item.serialNumber}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">N/A</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          className={
                            item.status === AssetStatus.AVAILABLE
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                              : item.status === AssetStatus.IN_USE
                              ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                              : item.status === AssetStatus.MAINTENANCE
                              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                              : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20'
                          }
                        >
                          {trAssetStatus(item.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {item.branch?.name || t('dispatch.studioMainVault')}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenStatusModal(item)}
                          className="h-8 text-xs"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5 mr-1" />
                          {t('dispatch.updateStatusBtn')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>

      {/* MODAL 1: ASSIGN CREW MEMBER */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={handleSubmitCrewAssignment}>
            <DialogHeader>
              <DialogTitle>{t('dispatch.assignModalTitle')}</DialogTitle>
              <DialogDescription>
                {t('dispatch.assignModalDesc', {
                  title: selectedBooking?.title || '',
                  code: selectedBooking?.bookingNumber || '',
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              {/* Select Team Member */}
              <div className="space-y-1.5">
                <Label htmlFor="crew-member">{t('dispatch.selectTeamMemberStar')}</Label>
                <Select value={selectedUserId} onValueChange={(val) => setSelectedUserId(val || '')}>
                  <SelectTrigger id="crew-member">
                    <SelectValue placeholder={t('dispatch.chooseCrewPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    {teamMembers.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{member.name}</span>
                          <span className="text-xs text-muted-foreground">
                            ({member.designation || member.employmentType})
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Role */}
              <div className="space-y-1.5">
                <Label htmlFor="crew-role">{t('bookings.operationalRole')}</Label>
                <Select value={selectedRole} onValueChange={(val) => setSelectedRole(val || '')}>
                  <SelectTrigger id="crew-role">
                    <SelectValue placeholder={t('bookings.selectRolePlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLE_PRESETS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Agreed Payment */}
              <div className="space-y-1.5">
                <Label htmlFor="agreed-payment">{t('dispatch.agreedPayoutInr')}</Label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-muted-foreground font-semibold">₹</span>
                  <Input
                    id="agreed-payment"
                    type="number"
                    min="0"
                    placeholder="e.g. 8000"
                    value={agreedPayment}
                    onChange={(e) => setAgreedPayment(e.target.value)}
                    className="pl-8"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t('dispatch.dayRateHint')}
                </p>
              </div>

              {/* Assignment Notes */}
              <div className="space-y-1.5">
                <Label htmlFor="assignment-notes">{t('dispatch.briefingNotesGear')}</Label>
                <Textarea
                  id="assignment-notes"
                  rows={3}
                  placeholder={t('dispatch.briefingPlaceholder')}
                  value={assignmentNotes}
                  onChange={(e) => setAssignmentNotes(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAssignModalOpen(false)}
                disabled={isAssigning}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={isAssigning}>
                {isAssigning ? t('dispatch.dispatchingBtn') : t('dispatch.confirmAssignNotifyBtn')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: ADD EQUIPMENT ITEM */}
      <Dialog open={equipmentModalOpen} onOpenChange={setEquipmentModalOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleCreateEquipment}>
            <DialogHeader>
              <DialogTitle>{t('dispatch.registerEquipmentTitle')}</DialogTitle>
              <DialogDescription>
                {t('dispatch.registerEquipmentDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="eq-name">{t('dispatch.itemNameStar')}</Label>
                <Input
                  id="eq-name"
                  placeholder={t('dispatch.itemNamePlaceholder')}
                  value={eqName}
                  onChange={(e) => setEqName(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="eq-cat">{t('dispatch.categoryStar')}</Label>
                  <Select
                    value={eqCategory}
                    onValueChange={(val) => {
                      if (val) setEqCategory(val as EquipmentCategory);
                    }}
                  >
                    <SelectTrigger id="eq-cat">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.values(EquipmentCategory).map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {trEquipCategory(cat)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="eq-stat">{t('dispatch.initialStatusLabel')}</Label>
                  <Select
                    value={eqStatus}
                    onValueChange={(val) => {
                      if (val) setEqStatus(val as AssetStatus);
                    }}
                  >
                    <SelectTrigger id="eq-stat">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.values(AssetStatus).map((s) => (
                        <SelectItem key={s} value={s}>
                          {trAssetStatus(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="eq-brand">{t('dispatch.brandLabel')}</Label>
                  <Input
                    id="eq-brand"
                    placeholder="e.g. Sony, DJI, Canon"
                    value={eqBrand}
                    onChange={(e) => setEqBrand(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="eq-model">{t('dispatch.modelNumberLabel')}</Label>
                  <Input
                    id="eq-model"
                    placeholder="e.g. ILCE-7M4"
                    value={eqModel}
                    onChange={(e) => setEqModel(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="eq-serial">{t('dispatch.serialNumberLabel')}</Label>
                <Input
                  id="eq-serial"
                  placeholder="e.g. SN-892184910"
                  value={eqSerial}
                  onChange={(e) => setEqSerial(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="eq-notes">{t('dispatch.notesAccessoriesLabel')}</Label>
                <Textarea
                  id="eq-notes"
                  rows={2}
                  placeholder={t('dispatch.notesAccessoriesPlaceholder')}
                  value={eqNotes}
                  onChange={(e) => setEqNotes(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEquipmentModalOpen(false)}
                disabled={isCreatingEquipment}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={isCreatingEquipment}>
                {isCreatingEquipment ? t('common.saving') : t('dispatch.addToInventoryBtn')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: UPDATE EQUIPMENT STATUS */}
      <Dialog open={statusChangeModalOpen} onOpenChange={setStatusChangeModalOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleSubmitStatusChange}>
            <DialogHeader>
              <DialogTitle>{t('dispatch.updateEquipStatusTitle')}</DialogTitle>
              <DialogDescription>
                {t('dispatch.updateEquipStatusDesc', {
                  name: targetEquipment?.name || '',
                  serial: targetEquipment?.serialNumber || t('dispatch.noSerial'),
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="update-stat">{t('dispatch.operationalStatusStar')}</Label>
                <Select
                  value={newStatus}
                  onValueChange={(val) => {
                    if (val) setNewStatus(val as AssetStatus);
                  }}
                >
                  <SelectTrigger id="update-stat">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.values(AssetStatus).map((s) => (
                      <SelectItem key={s} value={s}>
                        {trAssetStatus(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="status-note">{t('dispatch.maintenanceLocationNotes')}</Label>
                <Textarea
                  id="status-note"
                  rows={3}
                  placeholder={t('dispatch.maintenanceNotesPlaceholder')}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStatusChangeModalOpen(false)}
                disabled={isUpdatingStatus}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={isUpdatingStatus}>
                {isUpdatingStatus ? t('dispatch.updatingBtn') : t('common.saveChanges')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

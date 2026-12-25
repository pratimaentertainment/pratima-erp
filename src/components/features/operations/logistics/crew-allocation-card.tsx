'use client';

import * as React from 'react';
import { useState, useMemo } from 'react';
import {
  Users,
  UserPlus,
  Calendar,
  Clock,
  MapPin,
  IndianRupee,
  Phone,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Plus,
  Briefcase,
  ShieldCheck,
  UserCheck,
  Sparkles,
  X,
  Copy,
  Link2,
  MessageSquare,
  ExternalLink,
  Landmark,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { formatDateTime } from '@/lib/date';
import { cn } from '@/lib/utils';
import {
  assignCrewToSubEventAction,
  unassignCrewFromSubEventAction,
  createProjectFreelancerAction,
} from '@/actions/shoot-logistics.actions';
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
  'DIT / Lead Editor',
];

export interface CrewAllocationCardProps {
  booking: any;
  teamMembers: any[];
  freelancers?: any[];
  onRefresh: () => void;
  className?: string;
}

export function CrewAllocationCard({
  booking,
  teamMembers = [],
  freelancers = [],
  onRefresh,
  className,
}: CrewAllocationCardProps) {
  const { t } = useTranslation();
  const [modalOpen, setModalOpen] = useState(false);
  const [targetSubEventId, setTargetSubEventId] = useState<string>('');
  
  // Selection mode: IN_HOUSE or FREELANCE
  const [memberType, setMemberType] = useState<'IN_HOUSE' | 'FREELANCE'>('IN_HOUSE');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedFreelancerId, setSelectedFreelancerId] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<string>(ROLE_PRESETS[0]);
  const [payoutAmount, setPayoutAmount] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [expectedGearList, setExpectedGearList] = useState<string>('');
  const [showByogField, setShowByogField] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);

  // Inline Quick-Add Freelancer State
  const [showInlineAddFreelancer, setShowInlineAddFreelancer] = useState(false);
  const [newFreeName, setNewFreeName] = useState('');
  const [newFreePhone, setNewFreePhone] = useState('');
  const [newFreeSpecialty, setNewFreeSpecialty] = useState(ROLE_PRESETS[1]);
  const [newFreeDayRate, setNewFreeDayRate] = useState('');
  const [showInlineBankFields, setShowInlineBankFields] = useState(false);
  const [newFreeUpi, setNewFreeUpi] = useState('');
  const [newFreeAccNum, setNewFreeAccNum] = useState('');
  const [newFreeIfsc, setNewFreeIfsc] = useState('');
  const [newFreeBankName, setNewFreeBankName] = useState('');
  const [newFreeAccHolder, setNewFreeAccHolder] = useState('');
  const [isCreatingFreelancer, setIsCreatingFreelancer] = useState(false);

  // Merge prop freelancers with newly added inline freelancers without cascading useEffect setState
  const [addedFreelancers, setAddedFreelancers] = useState<any[]>([]);
  const localFreelancers = useMemo(() => {
    const map = new Map<string, any>();
    for (const f of addedFreelancers) map.set(f.id, f);
    for (const f of freelancers) map.set(f.id, f);
    return Array.from(map.values());
  }, [addedFreelancers, freelancers]);

  const subEvents = booking?.subEvents || [];

  // In-house staff members
  const inHouseMembers = useMemo(
    () => teamMembers.filter((m) => m.employmentType === 'IN_HOUSE' || !m.employmentType),
    [teamMembers]
  );

  const handleOpenAssign = (subEventId: string) => {
    setTargetSubEventId(subEventId);
    setMemberType('IN_HOUSE');
    setSelectedUserId('');
    setSelectedFreelancerId('');
    setSelectedRole(ROLE_PRESETS[0]);
    setPayoutAmount('');
    setNotes('');
    setExpectedGearList('');
    setShowByogField(false);
    setShowInlineAddFreelancer(false);
    setModalOpen(true);
  };

  // Quick Inline Freelancer Creation
  const handleCreateFreelancerInline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFreeName.trim() || !newFreePhone.trim()) {
      toast.error(t('bookings.toastNeedFreelancerNamePhone'));
      return;
    }

    setIsCreatingFreelancer(true);
    try {
      const res = await createProjectFreelancerAction({
        name: newFreeName.trim(),
        phone: newFreePhone.trim(),
        specialty: newFreeSpecialty,
        defaultDayRate: newFreeDayRate ? Number(newFreeDayRate) : null,
        accountHolderName: newFreeAccHolder.trim() || null,
        bankName: newFreeBankName.trim() || null,
        bankAccountNumber: newFreeAccNum.trim() || null,
        bankIfsc: newFreeIfsc.trim() ? newFreeIfsc.trim().toUpperCase() : null,
        upiId: newFreeUpi.trim() || null,
      });

      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to create freelancer');
        return;
      }

      toast.success(t('bookings.toastFreelancerAdded', { name: res.data.name }));
      setAddedFreelancers((prev) => [res.data, ...prev]);
      setMemberType('FREELANCE');
      setSelectedFreelancerId(res.data.id);
      setSelectedUserId('');
      setSelectedRole(res.data.specialty || ROLE_PRESETS[0]);
      if (res.data.defaultDayRate) {
        setPayoutAmount(String(res.data.defaultDayRate));
      }
      setShowInlineAddFreelancer(false);
      setShowInlineBankFields(false);
      setNewFreeName('');
      setNewFreePhone('');
      setNewFreeDayRate('');
      setNewFreeUpi('');
      setNewFreeAccNum('');
      setNewFreeIfsc('');
      setNewFreeBankName('');
      setNewFreeAccHolder('');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create freelancer');
    } finally {
      setIsCreatingFreelancer(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveUserId = memberType === 'IN_HOUSE' ? selectedUserId : null;
    const effectiveFreelancerId = memberType === 'FREELANCE' ? selectedFreelancerId : null;

    if ((!effectiveUserId && !effectiveFreelancerId) || !selectedRole || !targetSubEventId) {
      toast.error(t('bookings.toastSelectCrewAndRole'));
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await assignCrewToSubEventAction({
        bookingId: booking.id,
        subEventId: targetSubEventId,
        userId: effectiveUserId,
        freelancerId: effectiveFreelancerId,
        role: selectedRole,
        payoutAmount: payoutAmount ? Number(payoutAmount) : null,
        notes: notes || null,
        expectedGearList: expectedGearList.trim() || null,
      });

      if (!res.success) {
        toast.error(res.error || 'Failed to assign crew member');
        return;
      }

      const assignedName =
        memberType === 'IN_HOUSE'
          ? inHouseMembers.find((m) => m.id === selectedUserId)?.name || 'Staff'
          : localFreelancers.find((f) => f.id === selectedFreelancerId)?.name || 'Freelancer';

      toast.success(t('bookings.toastCrewAssignedRole', { name: assignedName, role: selectedRole }));
      setModalOpen(false);
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'Error assigning crew');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnassign = async (assignmentId: string) => {
    if (!confirm(t('bookings.confirmUnassign'))) return;

    setIsDeleting(assignmentId);
    try {
      const res = await unassignCrewFromSubEventAction(assignmentId);
      if (!res.success) {
        toast.error(res.error || 'Failed to unassign crew');
        return;
      }
      toast.success(t('bookings.toastCrewUnassigned'));
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'Error unassigning crew');
    } finally {
      setIsDeleting(null);
    }
  };

  const handleCopyMagicLink = (magicToken: string, crewName: string) => {
    if (!magicToken) {
      toast.error('Event pass token not available.');
      return;
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const passUrl = `${origin}/portal/crew/${magicToken}`;
    navigator.clipboard.writeText(passUrl);
    toast.success(t('bookings.toastCallSheetPassCopied', { name: crewName }));
  };

  const handleWhatsAppMagicLink = (magicToken: string, crewName: string, phone: string | null) => {
    if (!magicToken) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const passUrl = `${origin}/portal/crew/${magicToken}`;
    const cleanPhone = (phone || '').replace(/[^0-9]/g, '');
    const text = encodeURIComponent(
      `Hi ${crewName}, here is your digital event pass and shoot call sheet from FRAMIQ: ${passUrl}`
    );
    const whatsappUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${text}`
      : `https://wa.me/?text=${text}`;
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <Card className={cn('border-border/80 shadow-xs flex flex-col h-full', className)}>
      <CardHeader className="pb-3 border-b border-border/50">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold">{t('bookings.crewRosterTitle')}</CardTitle>
              <CardDescription className="text-xs">
                {t('bookings.crewRosterDesc')}
              </CardDescription>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 space-y-4 flex-1">
        {subEvents.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-xs">
            {t('bookings.noSubEventsConfigured')}
          </div>
        ) : (
          subEvents.map((sub: any) => {
            const assignments = sub.staffAssignments || [];

            return (
              <div
                key={sub.id}
                className="rounded-xl border border-border/70 overflow-hidden bg-card/60 shadow-xs"
              >
                {/* Function Header */}
                <div className="bg-muted/40 px-3 py-2.5 border-b border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold text-foreground">{sub.name}</h4>
                      <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-normal">
                        {t('bookings.crewUnit', { count: assignments.length })}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground mt-0.5">
                      {sub.eventDate && (
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {formatDateTime(sub.eventDate, 'dd MMM yyyy')}
                        </span>
                      )}
                      {(sub.startTime || sub.endTime) && (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {sub.startTime || 'TBD'} - {sub.endTime || 'TBD'}
                        </span>
                      )}
                      {sub.locationVenue && (
                        <span className="flex items-center gap-1 truncate max-w-xs">
                          <MapPin className="w-3 h-3" />
                          {sub.locationVenue}
                        </span>
                      )}
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenAssign(sub.id)}
                    className="h-7 text-xs gap-1 border-primary/30 hover:bg-primary/5 text-primary self-start sm:self-auto shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{t('bookings.checklist.assignCrewBtn')}</span>
                  </Button>
                </div>

                {/* Assigned Crew List */}
                <div className="p-3 divide-y divide-border/40">
                  {assignments.length === 0 ? (
                    <div className="py-3 text-center text-xs text-muted-foreground italic">
                      {t('bookings.noCrewForSubEvent', { name: sub.name })}
                    </div>
                  ) : (
                    assignments.map((asg: any) => {
                      const isFreelancer = Boolean(
                        asg.freelancerId ||
                        asg.freelancer ||
                        asg.user?.employmentType === 'FREELANCE' ||
                        asg.user?.employmentType === 'FREELANCER'
                      );

                      const crewName = asg.freelancer?.name || asg.user?.name || 'Crew Member';
                      const crewPhone = asg.freelancer?.phone || asg.user?.phone;

                      return (
                        <div
                          key={asg.id}
                          className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground truncate">
                                {crewName}
                              </span>
                              <Badge
                                variant="secondary"
                                className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20 text-[10px] px-1.5 py-0 shrink-0 font-medium"
                              >
                                {asg.role}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={cn(
                                  'text-[9px] px-1.5 py-0 font-medium shrink-0',
                                  isFreelancer
                                    ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30'
                                    : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                                )}
                              >
                                {isFreelancer ? t('bookings.projectFreelancerBadge') : t('bookings.inHouseStaffBadge')}
                              </Badge>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                              {crewPhone && (
                                <span className="flex items-center gap-1">
                                  <Phone className="w-2.5 h-2.5" />
                                  {crewPhone}
                                </span>
                              )}
                              {asg.payoutAmount !== null && asg.payoutAmount !== undefined && (
                                <span className="flex items-center gap-0.5 font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded text-[10px]">
                                  <IndianRupee className="w-2.5 h-2.5" />
                                  {Number(asg.payoutAmount).toLocaleString('en-IN')}{' '}
                                  {isFreelancer ? t('bookings.agreedFee') : t('bookings.payoutLabel')}
                                </span>
                              )}
                              {asg.notes && (
                                <span className="text-[10px] text-muted-foreground italic truncate max-w-xs">
                                  &quot;{asg.notes}&quot;
                                </span>
                              )}
                            </div>

                            {/* Contracted BYOG Gear List */}
                            {asg.expectedGearList && (
                              <div className="mt-1.5 p-2 rounded-md bg-amber-500/5 border border-amber-500/25 text-xs">
                                <div className="flex items-center gap-1.5 font-semibold text-[11px] text-amber-700 dark:text-amber-400">
                                  <Briefcase className="w-3 h-3 text-amber-600 shrink-0" />
                                  <span>{t('bookings.byogChecklistTitle')}</span>
                                </div>
                                <div className="text-[10px] text-muted-foreground font-mono whitespace-pre-line pl-4 pt-0.5 leading-relaxed">
                                  {asg.expectedGearList}
                                </div>
                              </div>
                            )}

                            {/* Audit Trail */}
                            <div className="pt-0.5">
                              {asg.assignedBy?.name ? (
                                <span className="text-[10px] text-muted-foreground/80 italic flex items-center gap-1">
                                  <ShieldCheck className="w-3 h-3 text-primary/70 shrink-0" />
                                  {t('bookings.assignedByOn')} <strong className="font-medium text-foreground/90">{asg.assignedBy.name}</strong> ({formatDateTime(asg.createdAt, 'dd MMM, hh:mm a')})
                                </span>
                              ) : asg.createdAt ? (
                                <span className="text-[10px] text-muted-foreground/70 italic flex items-center gap-1">
                                  <Clock className="w-2.5 h-2.5 shrink-0" />
                                  {t('bookings.allocatedOn', { date: formatDateTime(asg.createdAt, 'dd MMM, hh:mm a') })}
                                </span>
                              ) : null}
                            </div>

                            {/* Instant Magic Link & WhatsApp Pass Row */}
                            {asg.magicToken && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-border/40 mt-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleCopyMagicLink(asg.magicToken, crewName)}
                                  className="h-6 text-[10px] px-2 gap-1 bg-background hover:bg-muted font-medium text-foreground border-border shadow-2xs"
                                  title={t('bookings.copyMagicLink')}
                                >
                                  <Copy className="w-2.5 h-2.5 text-primary" />
                                  <span>{t('bookings.copyMagicLink')}</span>
                                </Button>
                                {crewPhone && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleWhatsAppMagicLink(asg.magicToken, crewName, crewPhone)}
                                    className="h-6 text-[10px] px-2 gap-1 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/20 font-medium shadow-2xs"
                                    title={t('bookings.whatsappPass')}
                                  >
                                    <MessageSquare className="w-2.5 h-2.5 text-emerald-600" />
                                    <span>{t('bookings.whatsappPass')}</span>
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>

                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleUnassign(asg.id)}
                            disabled={isDeleting === asg.id}
                            className="h-7 w-7 text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 shrink-0 mt-0.5"
                            title={t('bookings.removeFromRoster')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })
        )}
      </CardContent>

      {/* Assign Crew Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-primary" />
              <span>{t('bookings.assignCrewTitle')}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('bookings.assignCrewDesc')}
            </DialogDescription>
          </DialogHeader>

          {/* Inline Add Freelancer Form */}
          {showInlineAddFreelancer ? (
            <form onSubmit={handleCreateFreelancerInline} className="space-y-3 p-3 bg-amber-500/5 border border-amber-500/20 rounded-lg">
              <div className="flex items-center justify-between pb-1 border-b border-amber-500/20">
                <span className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  {t('bookings.addFreelancerZeroSeats')}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => setShowInlineAddFreelancer(false)}
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px]">{t('bookings.fullNameStar')}</Label>
                  <Input
                    placeholder="e.g. Amit Verma"
                    value={newFreeName}
                    onChange={(e) => setNewFreeName(e.target.value)}
                    className="h-8 text-xs"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">{t('bookings.mobileWhatsappStar')}</Label>
                  <Input
                    placeholder="e.g. 9876543210"
                    value={newFreePhone}
                    onChange={(e) => setNewFreePhone(e.target.value)}
                    className="h-8 text-xs"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px]">{t('bookings.specialtyStar')}</Label>
                  <Select value={newFreeSpecialty} onValueChange={(val) => setNewFreeSpecialty(val || '')}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-48">
                      {ROLE_PRESETS.map((r) => (
                        <SelectItem key={r} value={r} className="text-xs">
                          {r}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">{t('bookings.agreedDayRate')}</Label>
                  <Input
                    type="number"
                    placeholder="e.g. 6000"
                    value={newFreeDayRate}
                    onChange={(e) => setNewFreeDayRate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="rounded border bg-background/60 p-2 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowInlineBankFields((v) => !v)}
                  className="w-full flex items-center justify-between text-[11px] font-semibold text-foreground"
                >
                  <span className="flex items-center gap-1">
                    <Landmark className="w-3 h-3 text-primary" />
                    {t('bookings.bankUpiOptional')}
                  </span>
                  <span className="text-[10px] text-primary">
                    {showInlineBankFields ? t('bookings.hideLabel') : t('bookings.addLabel')}
                  </span>
                </button>
                {showInlineBankFields && (
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t">
                    <Input
                      placeholder={`${t('bookings.upiIdLabel')} (e.g. name@okaxis)`}
                      value={newFreeUpi}
                      onChange={(e) => setNewFreeUpi(e.target.value)}
                      className="h-7 text-[11px] font-mono col-span-2"
                    />
                    <Input
                      placeholder={t('bookings.accountHolderLabel')}
                      value={newFreeAccHolder}
                      onChange={(e) => setNewFreeAccHolder(e.target.value)}
                      className="h-7 text-[11px]"
                    />
                    <Input
                      placeholder={t('bookings.bankNameLabel')}
                      value={newFreeBankName}
                      onChange={(e) => setNewFreeBankName(e.target.value)}
                      className="h-7 text-[11px]"
                    />
                    <Input
                      placeholder={t('bookings.accountNumberLabel')}
                      value={newFreeAccNum}
                      onChange={(e) => setNewFreeAccNum(e.target.value)}
                      className="h-7 text-[11px] font-mono"
                    />
                    <Input
                      placeholder={t('bookings.ifscCodeLabel')}
                      value={newFreeIfsc}
                      onChange={(e) => setNewFreeIfsc(e.target.value.toUpperCase())}
                      maxLength={11}
                      className="h-7 text-[11px] font-mono uppercase"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowInlineAddFreelancer(false)}
                  className="h-7 text-xs"
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isCreatingFreelancer}
                  className="h-7 text-xs font-semibold gap-1"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{isCreatingFreelancer ? t('common.saving') : t('bookings.saveSelect')}</span>
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleAssignSubmit} className="space-y-4 py-2">
              {/* Type Switcher Tabs */}
              <div className="grid grid-cols-2 p-1 bg-muted rounded-lg text-xs gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setMemberType('IN_HOUSE');
                    setSelectedFreelancerId('');
                  }}
                  className={cn(
                    'py-1.5 px-3 rounded-md font-medium transition-all text-center flex items-center justify-center gap-1.5',
                    memberType === 'IN_HOUSE'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{t('bookings.inHouseStaff')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMemberType('FREELANCE');
                    setSelectedUserId('');
                  }}
                  className={cn(
                    'py-1.5 px-3 rounded-md font-medium transition-all text-center flex items-center justify-center gap-1.5',
                    memberType === 'FREELANCE'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>{t('bookings.projectFreelancer')}</span>
                </button>
              </div>

              {/* Selection for In-House Staff */}
              {memberType === 'IN_HOUSE' ? (
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">{t('bookings.selectInHouseMemberLabel')}</Label>
                  <Select value={selectedUserId} onValueChange={(val) => setSelectedUserId(val || '')}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder={t('bookings.chooseEmployeePlaceholder')} />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {inHouseMembers.length === 0 ? (
                        <div className="p-2 text-center text-xs text-muted-foreground">
                          {t('bookings.noInHouseRegistered')}
                        </div>
                      ) : (
                        inHouseMembers.map((member) => (
                          <SelectItem key={member.id} value={member.id} className="text-xs">
                            <div className="flex items-center justify-between w-full gap-2">
                              <span>{member.name}</span>
                              <span className="text-[10px] text-muted-foreground">
                                {member.designation || 'Staff'}
                              </span>
                            </div>
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                /* Selection for Project Freelancer */
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium">{t('bookings.selectFreelancerLabel')}</Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowInlineAddFreelancer(true)}
                      className="h-6 text-[11px] text-amber-700 dark:text-amber-400 gap-1 px-1.5 hover:bg-amber-500/10 font-semibold"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{t('bookings.addProjectFreelancer')}</span>
                    </Button>
                  </div>

                  <Select
                    value={selectedFreelancerId}
                    onValueChange={(val) => {
                      setSelectedFreelancerId(val || '');
                      const matched = localFreelancers.find((f) => f.id === val);
                      if (matched?.defaultDayRate) {
                        setPayoutAmount(String(matched.defaultDayRate));
                      }
                      if (matched?.specialty) {
                        setSelectedRole(matched.specialty);
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder={t('bookings.chooseFreelancerPlaceholder')} />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {localFreelancers.length === 0 ? (
                        <div className="p-2 text-center text-xs text-muted-foreground">
                          {t('bookings.noFreelancersYetHint')}
                        </div>
                      ) : (
                        localFreelancers.map((free) => (
                          <SelectItem key={free.id} value={free.id} className="text-xs">
                            <div className="flex items-center justify-between w-full gap-2">
                              <span>{free.name}</span>
                              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                                {free.specialty || t('bookings.freelancerBadge')}
                              </span>
                            </div>
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>

                  <p className="text-[10px] text-muted-foreground">
                    {t('bookings.freelancerNoSeatsHint')}
                  </p>
                </div>
              )}

              {/* Designated Role */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">{t('bookings.operationalRole')}</Label>
                <Select value={selectedRole} onValueChange={(val) => setSelectedRole(val || ROLE_PRESETS[0])}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder={t('bookings.selectRolePlaceholder')} />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {ROLE_PRESETS.map((role) => (
                      <SelectItem key={role} value={role} className="text-xs">
                        {role}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Payout Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">
                    {memberType === 'FREELANCE'
                      ? t('bookings.agreedProjectRateLabel')
                      : t('bookings.functionPayoutBonusLabel')}
                  </Label>
                  {memberType === 'FREELANCE' && (
                    <Badge variant="outline" className="text-[9px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300">
                      {t('bookings.perEventPayout')}
                    </Badge>
                  )}
                </div>
                <Input
                  type="number"
                  min="0"
                  placeholder="e.g., 5000"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              {/* Contracted Gear to Bring (BYOG) */}
              {(memberType === 'FREELANCE' || showByogField) ? (
                <div className="space-y-1.5 p-3 rounded-lg bg-amber-500/5 border border-amber-500/25">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-amber-600" />
                      <span>{t('bookings.byogLabel')}</span>
                    </Label>
                    <Badge variant="outline" className="text-[9px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300">
                      {t('bookings.callSheetChecklistBadge')}
                    </Badge>
                  </div>
                  <p className="text-[10px] text-muted-foreground leading-normal">
                    {t('bookings.byogHelper')}
                  </p>
                  <textarea
                    rows={3}
                    value={expectedGearList}
                    onChange={(e) => setExpectedGearList(e.target.value)}
                    placeholder="e.g. Sony A7IV Body&#10;Sony 24-70mm f/2.8 GM&#10;Godox V1 Flash + 2 spare batteries&#10;2x 128GB V90 SD cards"
                    className="w-full text-xs font-mono rounded-md border border-amber-500/30 bg-background px-3 py-2 text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-500"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowByogField(true)}
                  className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 underline underline-offset-2 decoration-muted-foreground/50 hover:decoration-foreground py-0.5"
                >
                  {t('bookings.addByogToggle')}
                </button>
              )}

              {/* Assignment Notes */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">{t('bookings.assignmentInstructionsLabel')}</Label>
                <Input
                  placeholder={t('bookings.assignmentInstructionsPlaceholder')}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setModalOpen(false)}
                  className="text-xs"
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    isSubmitting ||
                    (memberType === 'IN_HOUSE' ? !selectedUserId : !selectedFreelancerId)
                  }
                  className="text-xs font-bold gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? t('bookings.assigning') : t('bookings.confirmAssignment')}</span>
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

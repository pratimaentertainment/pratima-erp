'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  completeFollowUpQuickAction,
  rescheduleFollowUpQuickAction,
} from '@/actions/follow-up-dashboard.actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { format } from 'date-fns';
import {
  Phone,
  MessageSquare,
  Calendar,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Check,
  Search,
  Columns3,
  LayoutList,
  User as UserIcon,
  RotateCcw,
  X,
  ExternalLink,
  Flame,
  CalendarDays,
  Video,
  Mail,
  Users,
  Eye,
  EyeOff,
  ChevronLeft,
} from 'lucide-react';
import {
  isClosedLeadStatus,
  sortActiveFollowUpsAsc,
  sortCompletedFollowUpsDesc,
} from '@/lib/utils/follow-up.utils';
import { useTranslation } from '@/providers/i18n-context';

interface FollowUpRecord {
  id: string;
  tenantId: string;
  leadId: string;
  assignedToId?: string | null;
  type: 'CALL' | 'WHATSAPP' | 'EMAIL' | 'MEETING' | 'VIDEO_CALL';
  status: 'PENDING' | 'COMPLETED' | 'CANCELLED' | 'RESCHEDULED';
  followUpDate: string | Date;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  notes?: string | null;
  outcome?: string | null;
  completedAt?: string | Date | null;
  lead: {
    id: string;
    leadCode: string;
    status: string;
    expectedRevenue?: number | null;
    customer?: {
      id: string;
      firstName: string;
      lastName?: string | null;
      name?: string | null;
      phone?: string | null;
      email?: string | null;
    } | null;
    assignedTo?: {
      id: string;
      name: string;
      email: string;
    } | null;
    package?: {
      id: string;
      name: string;
    } | null;
  };
  assignedTo?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

interface FollowUpDashboardData {
  overdue: FollowUpRecord[];
  today: FollowUpRecord[];
  upcoming: FollowUpRecord[];
  completed: FollowUpRecord[];
  stats: {
    totalPending: number;
    overdueCount: number;
    todayCount: number;
    upcomingCount: number;
    completedCount: number;
  };
}

function cleanPhoneNumber(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/[^0-9]/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function FollowUpClient({
  initialData,
  referenceNowIso,
}: {
  initialData: FollowUpDashboardData;
  referenceNowIso: string;
}) {
  const { t } = useTranslation();
  const [data, setData] = React.useState<FollowUpDashboardData>(initialData);
  const [prevInitialData, setPrevInitialData] = React.useState<FollowUpDashboardData>(initialData);
  const [viewMode, setViewMode] = React.useState<'board' | 'list'>('board');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [typeFilter, setTypeFilter] = React.useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = React.useState<string>('ALL');
  const [showClosedLeads, setShowClosedLeads] = React.useState<boolean>(false);

  if (initialData !== prevInitialData) {
    setPrevInitialData(initialData);
    setData(initialData);
  }

  const referenceNowMs = React.useMemo(() => {
    const ms = Date.parse(referenceNowIso);
    return Number.isFinite(ms) ? ms : 0;
  }, [referenceNowIso]);

  // Dialog State: Quick Completion
  const [completeModalItem, setCompleteModalItem] = React.useState<FollowUpRecord | null>(null);
  const [completeOutcome, setCompleteOutcome] = React.useState<string>('INTERESTED');
  const [completeNotes, setCompleteNotes] = React.useState<string>('');
  const [isCompleting, setIsCompleting] = React.useState<boolean>(false);

  // Dialog State: Reschedule
  const [rescheduleModalItem, setRescheduleModalItem] = React.useState<FollowUpRecord | null>(null);
  const [rescheduleDate, setRescheduleDate] = React.useState<string>('');
  const [rescheduleReason, setRescheduleReason] = React.useState<string>('');
  const [isRescheduling, setIsRescheduling] = React.useState<boolean>(false);

  // Count active follow-ups belonging to closed WON/LOST leads so hidden items are surfaced transparently
  const hiddenClosedCount = React.useMemo(() => {
    return [...data.overdue, ...data.today, ...data.upcoming].filter((item) =>
      isClosedLeadStatus(item.lead?.status)
    ).length;
  }, [data.overdue, data.today, data.upcoming]);

  const scopedOverdue = React.useMemo(() => {
    const list = showClosedLeads
      ? data.overdue
      : data.overdue.filter((item) => !isClosedLeadStatus(item.lead?.status));
    return sortActiveFollowUpsAsc(list);
  }, [data.overdue, showClosedLeads]);

  const scopedToday = React.useMemo(() => {
    const list = showClosedLeads
      ? data.today
      : data.today.filter((item) => !isClosedLeadStatus(item.lead?.status));
    return sortActiveFollowUpsAsc(list);
  }, [data.today, showClosedLeads]);

  const scopedUpcoming = React.useMemo(() => {
    const list = showClosedLeads
      ? data.upcoming
      : data.upcoming.filter((item) => !isClosedLeadStatus(item.lead?.status));
    return sortActiveFollowUpsAsc(list);
  }, [data.upcoming, showClosedLeads]);

  const scopedCompleted = React.useMemo(() => {
    const list = showClosedLeads
      ? data.completed
      : data.completed.filter((item) => !isClosedLeadStatus(item.lead?.status));
    return sortCompletedFollowUpsDesc(list);
  }, [data.completed, showClosedLeads]);

  const visibleStats = React.useMemo(
    () => ({
      totalPending: scopedOverdue.length + scopedToday.length + scopedUpcoming.length,
      overdueCount: scopedOverdue.length,
      todayCount: scopedToday.length,
      upcomingCount: scopedUpcoming.length,
    }),
    [scopedOverdue.length, scopedToday.length, scopedUpcoming.length]
  );

  // Active filter helper
  const filterList = React.useCallback(
    (list: FollowUpRecord[]) => {
      return list.filter((item) => {
        const q = searchQuery.toLowerCase().trim();
        const customer = item.lead?.customer;
        const customerName =
          [customer?.firstName, customer?.lastName].filter(Boolean).join(' ').trim() ||
          customer?.name ||
          'Valued Client';
        const phone = customer?.phone || '';
        const email = customer?.email || '';
        const leadCode = item.lead?.leadCode || '';
        const assignedName = item.assignedTo?.name || item.lead?.assignedTo?.name || '';
        const notes = item.notes || '';

        const matchesSearch =
          !q ||
          customerName.toLowerCase().includes(q) ||
          phone.toLowerCase().includes(q) ||
          email.toLowerCase().includes(q) ||
          leadCode.toLowerCase().includes(q) ||
          assignedName.toLowerCase().includes(q) ||
          notes.toLowerCase().includes(q);

        const matchesType = typeFilter === 'ALL' || item.type === typeFilter;
        const matchesPriority = priorityFilter === 'ALL' || item.priority === priorityFilter;

        return matchesSearch && matchesType && matchesPriority;
      });
    },
    [searchQuery, typeFilter, priorityFilter]
  );

  const filteredOverdue = React.useMemo(() => filterList(scopedOverdue), [scopedOverdue, filterList]);
  const filteredToday = React.useMemo(() => filterList(scopedToday), [scopedToday, filterList]);
  const filteredUpcoming = React.useMemo(() => filterList(scopedUpcoming), [scopedUpcoming, filterList]);
  const filteredCompleted = React.useMemo(() => filterList(scopedCompleted), [scopedCompleted, filterList]);

  const typeFilterItems = React.useMemo(
    () => [
      { value: 'ALL', label: t('followUps.typeAll') },
      { value: 'CALL', label: t('followUps.typePrefix', { label: t('followUps.types.call') }) },
      { value: 'WHATSAPP', label: t('followUps.typePrefix', { label: t('followUps.types.whatsapp') }) },
      { value: 'EMAIL', label: t('followUps.typePrefix', { label: t('followUps.types.email') }) },
      { value: 'MEETING', label: t('followUps.typePrefix', { label: t('followUps.types.meeting') }) },
      {
        value: 'VIDEO_CALL',
        label: t('followUps.typePrefix', { label: t('followUps.types.videoCall') }),
      },
    ],
    [t]
  );

  const priorityFilterItems = React.useMemo(
    () => [
      { value: 'ALL', label: t('followUps.priorityAll') },
      { value: 'URGENT', label: t('followUps.priorityPrefix', { label: t('common.priority.urgent') }) },
      { value: 'HIGH', label: t('followUps.priorityPrefix', { label: t('common.priority.high') }) },
      { value: 'MEDIUM', label: t('followUps.priorityPrefix', { label: t('common.priority.medium') }) },
      { value: 'LOW', label: t('followUps.priorityPrefix', { label: t('common.priority.low') }) },
    ],
    [t]
  );

  const displayTypeLabel =
    typeFilterItems.find((item) => item.value === typeFilter)?.label || t('followUps.typeAll');
  const displayPriorityLabel =
    priorityFilterItems.find((item) => item.value === priorityFilter)?.label ||
    t('followUps.priorityAll');

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'CALL':
        return t('followUps.types.call');
      case 'WHATSAPP':
        return t('followUps.types.whatsapp');
      case 'EMAIL':
        return t('followUps.types.email');
      case 'MEETING':
        return t('followUps.types.meeting');
      case 'VIDEO_CALL':
        return t('followUps.types.videoCall');
      default:
        return type;
    }
  };

  // Quick Complete Execution
  const handleQuickComplete = async (item: FollowUpRecord, outcome?: string, notes?: string) => {
    setIsCompleting(true);
    // Optimistic remove
    const prev = { ...data };
    setData((d) => ({
      ...d,
      overdue: d.overdue.filter((f) => f.id !== item.id),
      today: d.today.filter((f) => f.id !== item.id),
      upcoming: d.upcoming.filter((f) => f.id !== item.id),
      completed: [{ ...item, status: 'COMPLETED', completedAt: new Date(), outcome: outcome || 'OTHER' }, ...d.completed],
      stats: {
        ...d.stats,
        totalPending: Math.max(0, d.stats.totalPending - 1),
        completedCount: d.stats.completedCount + 1,
      },
    }));

    try {
      const res = await completeFollowUpQuickAction(item.id, notes, outcome);
      if (res.success) {
        toast.success(res.message || t('followUps.toastCompleted'));
        setCompleteModalItem(null);
        setCompleteNotes('');
      } else {
        setData(prev);
        toast.error(res.error || t('leads.toastFollowUpCompleteFailed'));
      }
    } catch (err: any) {
      setData(prev);
      toast.error(err.message || t('followUps.toastCompleteError'));
    } finally {
      setIsCompleting(false);
    }
  };

  // Reschedule Execution
  const handleRescheduleSubmit = async () => {
    if (!rescheduleModalItem || !rescheduleDate) return;
    setIsRescheduling(true);
    try {
      const res = await rescheduleFollowUpQuickAction(
        rescheduleModalItem.id,
        rescheduleDate,
        rescheduleReason
      );
      if (res.success) {
        toast.success(res.message || t('followUps.toastRescheduled'));
        if (res.data) {
          const updated = res.data;
          const targetDate = new Date(rescheduleDate);
          const now = new Date();
          const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
          const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

          setData((d) => {
            const cleanOverdue = d.overdue.filter((f) => f.id !== updated.id);
            const cleanToday = d.today.filter((f) => f.id !== updated.id);
            const cleanUpcoming = d.upcoming.filter((f) => f.id !== updated.id);

            if (targetDate < todayStart) {
              return { ...d, overdue: sortActiveFollowUpsAsc([...cleanOverdue, updated]), today: cleanToday, upcoming: cleanUpcoming };
            } else if (targetDate >= todayStart && targetDate <= todayEnd) {
              return { ...d, overdue: cleanOverdue, today: sortActiveFollowUpsAsc([...cleanToday, updated]), upcoming: cleanUpcoming };
            } else {
              return { ...d, overdue: cleanOverdue, today: cleanToday, upcoming: sortActiveFollowUpsAsc([...cleanUpcoming, updated]) };
            }
          });
        }
        setRescheduleModalItem(null);
        setRescheduleDate('');
        setRescheduleReason('');
      } else {
        toast.error(res.error || t('followUps.toastRescheduleFailed'));
      }
    } catch (err: any) {
      toast.error(err.message || t('followUps.toastUnexpectedError'));
    } finally {
      setIsRescheduling(false);
    }
  };

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'CALL':
        return <Phone className="w-3 h-3 text-blue-500" />;
      case 'WHATSAPP':
        return <MessageSquare className="w-3 h-3 text-emerald-500" />;
      case 'EMAIL':
        return <Mail className="w-3 h-3 text-purple-500" />;
      case 'MEETING':
        return <Users className="w-3 h-3 text-amber-500" />;
      case 'VIDEO_CALL':
        return <Video className="w-3 h-3 text-cyan-500" />;
      default:
        return <Calendar className="w-3 h-3 text-slate-500" />;
    }
  };

  const getPriorityBadge = (priority: string) => {
    switch (priority) {
      case 'URGENT':
        return (
          <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4 uppercase font-bold">
            {t('common.priority.urgent')}
          </Badge>
        );
      case 'HIGH':
        return (
          <Badge className="text-[10px] px-1.5 py-0 h-4 bg-orange-500 text-white uppercase font-bold">
            {t('common.priority.high')}
          </Badge>
        );
      case 'MEDIUM':
        return (
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 text-muted-foreground uppercase">
            {t('common.priority.medium')}
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 uppercase">
            {t('common.priority.low')}
          </Badge>
        );
    }
  };

  // Card Component
  const renderCard = (item: FollowUpRecord, category: 'overdue' | 'today' | 'upcoming' | 'completed') => {
    const customer = item.lead?.customer;
    const customerName =
      [customer?.firstName, customer?.lastName].filter(Boolean).join(' ').trim() ||
      customer?.name ||
      t('followUps.valuedClient');
    const phone = customer?.phone || '';
    const cleanPhone = cleanPhoneNumber(phone);
    const assignedName = item.assignedTo?.name || item.lead?.assignedTo?.name || t('common.unassigned');
    const dateObj = new Date(item.followUpDate);
    const isOverdueItem =
      category === 'overdue' ||
      (category !== 'completed' && Number.isFinite(dateObj.getTime()) && dateObj.getTime() < referenceNowMs);

    return (
      <div
        key={item.id}
        className={`rounded-xl border bg-card p-4 shadow-xs transition-all duration-150 hover:shadow-md space-y-3 ${
          category === 'overdue'
            ? 'border-rose-200/80 dark:border-rose-950/60 bg-gradient-to-b from-rose-50/20 to-card'
            : category === 'today'
            ? 'border-indigo-200/80 dark:border-indigo-950/60 bg-gradient-to-b from-indigo-50/20 to-card'
            : 'border-border/80'
        }`}
      >
        {/* Top: Scheduled Time & Priority Badge */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            {getTypeIcon(item.type)}
            <span>{getTypeLabel(item.type)}</span>
            <span className="text-muted-foreground/60">•</span>
            <span
              className={`text-[11px] font-medium ${
                isOverdueItem
                  ? 'text-rose-600 dark:text-rose-400 font-bold'
                  : category === 'today'
                  ? 'text-indigo-600 dark:text-indigo-400 font-bold'
                  : 'text-muted-foreground'
              }`}
            >
              {category === 'overdue'
                ? t('followUps.overdueAt', { date: format(dateObj, 'dd MMM, p') })
                : category === 'today'
                ? t('followUps.todayAt', { time: format(dateObj, 'p') })
                : format(dateObj, 'dd MMM, p')}
            </span>
          </div>

          {getPriorityBadge(item.priority)}
        </div>

        {/* Customer & Lead Details */}
        <div>
          <h4 className="text-sm font-bold text-foreground truncate" title={customerName}>
            {customerName}
          </h4>
          <div className="flex items-center gap-2 mt-1">
            <Link
              href={`/leads/${item.leadId}`}
              className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5"
            >
              <span>{item.lead?.leadCode}</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </Link>
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 font-semibold">
              {item.lead?.status}
            </Badge>
            {item.status === 'RESCHEDULED' && (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 h-4 font-medium bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800"
              >
                {t('dashboard.rescheduled')}
              </Badge>
            )}
            {item.lead?.package?.name && (
              <span className="text-[10px] text-muted-foreground truncate max-w-[120px]">
                {item.lead.package.name}
              </span>
            )}
          </div>
        </div>

        {/* Notes Snippet */}
        {item.notes && (
          <div className="p-2 rounded-lg bg-muted/40 text-[11px] text-muted-foreground leading-snug line-clamp-2 italic">
            &quot;{item.notes}&quot;
          </div>
        )}

        {/* Executive Assignment & Contact / Actions */}
        <div className="pt-2 border-t flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground truncate max-w-[110px]" title={assignedName}>
            <UserIcon className="w-3 h-3 shrink-0" />
            <span className="truncate">{assignedName}</span>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-1">
            {/* WhatsApp */}
            {cleanPhone ? (
              <a
                href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                  `Hi ${customerName}, following up regarding your photography inquiry with our studio.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                title={t('leads.chatOnWhatsapp')}
                className="inline-flex items-center justify-center h-7 w-7 rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100 hover:text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800 transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
              </a>
            ) : null}

            {/* Direct Call */}
            {phone ? (
              <a
                href={`tel:${phone}`}
                title={t('inquiries.callClient')}
                className="inline-flex items-center justify-center h-7 w-7 rounded-md bg-blue-50 text-blue-600 hover:bg-blue-100 hover:text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800 transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
              </a>
            ) : null}

            {/* Reschedule Button */}
            {category !== 'completed' && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setRescheduleModalItem(item);
                  setRescheduleDate(format(new Date(item.followUpDate), "yyyy-MM-dd'T'HH:mm"));
                }}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                title={t('followUps.rescheduleTooltip')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </Button>
            )}

            {/* Quick Complete Button */}
            {category !== 'completed' ? (
              <Button
                size="sm"
                onClick={() => setCompleteModalItem(item)}
                className="h-7 text-xs font-semibold px-2 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                title={t('followUps.markDoneTooltip')}
              >
                <Check className="w-3 h-3" />
                <span>{t('followUps.doneBtn')}</span>
              </Button>
            ) : (
              <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[10px]">
                {t('common.status.completed')}
              </Badge>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="p-2 border rounded-lg hover:bg-accent transition-colors"
            title={t('followUps.backToDashboard')}
          >
            <ChevronLeft className="w-5 h-5 text-muted-foreground" />
          </Link>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              {t('followUps.pageTitle')}
            </h1>
            <p className="text-muted-foreground text-xs sm:text-sm mt-1">
              {t('followUps.pageSubtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/leads">
            <Button variant="outline" size="sm" className="h-9 text-xs font-semibold gap-1.5">
              <span>{t('followUps.viewAllLeads')}</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Top Value KPI Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border bg-card flex items-center justify-between shadow-xs">
          <div>
            <div className="text-xs text-muted-foreground font-medium">
              {t('followUps.pendingFollowUps')}
            </div>
            <div className="text-2xl font-black text-foreground mt-0.5">{visibleStats.totalPending}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-50/20 dark:bg-rose-950/20 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-xs text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{t('followUps.overdueStat')}</span>
            </div>
            <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-0.5">
              {visibleStats.overdueCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center font-bold">
            <Flame className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-xl border border-indigo-500/20 bg-indigo-50/20 dark:bg-indigo-950/20 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold flex items-center gap-1">
              <CalendarDays className="w-3.5 h-3.5" />
              <span>{t('followUps.dueTodayStat')}</span>
            </div>
            <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-0.5">
              {visibleStats.todayCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center font-bold">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-xl border bg-card flex items-center justify-between shadow-xs">
          <div>
            <div className="text-xs text-muted-foreground font-medium">
              {t('followUps.upcomingStat')}
            </div>
            <div className="text-2xl font-black text-foreground mt-0.5">{visibleStats.upcomingCount}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-muted-foreground">
            <Calendar className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Control & Search Toolbar */}
      <div className="flex flex-col lg:flex-row gap-3 justify-between items-start lg:items-center bg-card border rounded-xl p-4 shadow-xs">
        <div className="flex flex-1 flex-wrap items-center gap-2.5 w-full lg:w-auto">
          {/* Search */}
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={t('followUps.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-8 h-9 text-xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={t('common.clearSearch')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Type Filter */}
          <Select
            value={typeFilter}
            onValueChange={(val) => setTypeFilter(val || 'ALL')}
            items={typeFilterItems}
          >
            <SelectTrigger className="w-[155px] h-9 text-xs">
              <SelectValue placeholder={t('followUps.typeAll')}>{displayTypeLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {typeFilterItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Priority Filter */}
          <Select
            value={priorityFilter}
            onValueChange={(val) => setPriorityFilter(val || 'ALL')}
            items={priorityFilterItems}
          >
            <SelectTrigger className="w-[160px] h-9 text-xs">
              <SelectValue placeholder={t('followUps.priorityAll')}>
                {displayPriorityLabel}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {priorityFilterItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Show Closed Leads (WON/LOST) Toggle */}
          <Button
            type="button"
            variant={showClosedLeads ? 'secondary' : 'outline'}
            size="sm"
            aria-pressed={showClosedLeads}
            onClick={() => setShowClosedLeads((prev) => !prev)}
            className="h-9 text-xs font-medium gap-1.5"
          >
            {showClosedLeads ? (
              <Eye className="w-3.5 h-3.5 text-primary" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 text-muted-foreground" />
            )}
            <span>{t('followUps.showClosedLeads')}</span>
          </Button>

          {!showClosedLeads && hiddenClosedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowClosedLeads(true)}
              className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-dashed bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              {t('followUps.hiddenClosedNote', { count: hiddenClosedCount })}
            </button>
          )}
        </div>

        {/* View Switcher */}
        <div className="inline-flex rounded-lg border bg-muted/50 p-1 self-end sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('board')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              viewMode === 'board'
                ? 'bg-background text-foreground shadow-xs font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Columns3 className="w-4 h-4" />
            <span>{t('followUps.columnsView')}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              viewMode === 'list'
                ? 'bg-background text-foreground shadow-xs font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <LayoutList className="w-4 h-4" />
            <span>{t('followUps.listView')}</span>
          </button>
        </div>
      </div>

      {/* KANBAN-STYLE THREE-COLUMN DASHBOARD */}
      {viewMode === 'board' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          {/* 1. OVERDUE COLUMN */}
          <div className="flex flex-col rounded-xl border bg-card/60 backdrop-blur-xs border-t-4 border-t-rose-500 overflow-hidden shadow-xs">
            <div className="p-3.5 border-b bg-card/90 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <h3 className="text-xs font-bold text-foreground tracking-tight">
                  {t('followUps.colOverdueTitle')}
                </h3>
              </div>
              <Badge variant="destructive" className="text-xs font-bold px-2 py-0.5 rounded-full">
                {filteredOverdue.length}
              </Badge>
            </div>

            <div className="p-3 space-y-3 min-h-[500px] max-h-[calc(100vh-320px)] overflow-y-auto">
              {filteredOverdue.length === 0 ? (
                <div className="h-44 border-2 border-dashed rounded-lg flex flex-col items-center justify-center p-4 text-center text-muted-foreground/60">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500/60 mb-2" />
                  <p className="text-xs font-medium text-foreground">{t('followUps.zeroOverdueTitle')}</p>
                  <p className="text-[11px] mt-0.5">{t('followUps.zeroOverdueDesc')}</p>
                </div>
              ) : (
                filteredOverdue.map((item) => renderCard(item, 'overdue'))
              )}
            </div>
          </div>

          {/* 2. TODAY COLUMN */}
          <div className="flex flex-col rounded-xl border bg-card/60 backdrop-blur-xs border-t-4 border-t-indigo-500 overflow-hidden shadow-xs">
            <div className="p-3.5 border-b bg-card/90 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                <h3 className="text-xs font-bold text-foreground tracking-tight">
                  {t('followUps.colTodayTitle')}
                </h3>
              </div>
              <Badge className="bg-indigo-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                {filteredToday.length}
              </Badge>
            </div>

            <div className="p-3 space-y-3 min-h-[500px] max-h-[calc(100vh-320px)] overflow-y-auto">
              {filteredToday.length === 0 ? (
                <div className="h-44 border-2 border-dashed rounded-lg flex flex-col items-center justify-center p-4 text-center text-muted-foreground/60">
                  <Clock className="w-8 h-8 text-indigo-500/60 mb-2" />
                  <p className="text-xs font-medium text-foreground">{t('followUps.zeroTodayTitle')}</p>
                  <p className="text-[11px] mt-0.5">{t('followUps.zeroTodayDesc')}</p>
                </div>
              ) : (
                filteredToday.map((item) => renderCard(item, 'today'))
              )}
            </div>
          </div>

          {/* 3. UPCOMING COLUMN */}
          <div className="flex flex-col rounded-xl border bg-card/60 backdrop-blur-xs border-t-4 border-t-slate-500 overflow-hidden shadow-xs">
            <div className="p-3.5 border-b bg-card/90 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-500" />
                <h3 className="text-xs font-bold text-foreground tracking-tight">
                  {t('followUps.colUpcomingTitle')}
                </h3>
              </div>
              <Badge variant="secondary" className="text-xs font-bold px-2 py-0.5 rounded-full">
                {filteredUpcoming.length}
              </Badge>
            </div>

            <div className="p-3 space-y-3 min-h-[500px] max-h-[calc(100vh-320px)] overflow-y-auto">
              {filteredUpcoming.length === 0 ? (
                <div className="h-44 border-2 border-dashed rounded-lg flex flex-col items-center justify-center p-4 text-center text-muted-foreground/60">
                  <Calendar className="w-8 h-8 text-muted-foreground/40 mb-2" />
                  <p className="text-xs font-medium text-foreground">{t('followUps.zeroUpcomingTitle')}</p>
                  <p className="text-[11px] mt-0.5">{t('followUps.zeroUpcomingDesc')}</p>
                </div>
              ) : (
                filteredUpcoming.map((item) => renderCard(item, 'upcoming'))
              )}
            </div>
          </div>
        </div>
      )}

      {/* LIST VIEW (TABBED) */}
      {viewMode === 'list' && (
        <div className="space-y-6">
          {/* Overdue Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <h3 className="text-sm font-bold text-rose-600 dark:text-rose-400">
                {t('followUps.listOverdueHeading', { count: filteredOverdue.length })}
              </h3>
            </div>
            {filteredOverdue.length === 0 ? (
              <div className="p-4 border rounded-xl text-center text-xs text-muted-foreground bg-muted/20">
                {t('followUps.listOverdueEmpty')}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredOverdue.map((item) => renderCard(item, 'overdue'))}
              </div>
            )}
          </div>

          {/* Today Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              <h3 className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                {t('followUps.listTodayHeading', { count: filteredToday.length })}
              </h3>
            </div>
            {filteredToday.length === 0 ? (
              <div className="p-4 border rounded-xl text-center text-xs text-muted-foreground bg-muted/20">
                {t('followUps.listTodayEmpty')}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredToday.map((item) => renderCard(item, 'today'))}
              </div>
            )}
          </div>

          {/* Upcoming Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-slate-500" />
              <h3 className="text-sm font-bold text-foreground">
                {t('followUps.listUpcomingHeading', { count: filteredUpcoming.length })}
              </h3>
            </div>
            {filteredUpcoming.length === 0 ? (
              <div className="p-4 border rounded-xl text-center text-xs text-muted-foreground bg-muted/20">
                {t('followUps.listUpcomingEmpty')}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredUpcoming.map((item) => renderCard(item, 'upcoming'))}
              </div>
            )}
          </div>

          {/* Completed Section (Muted, Sorted by completedAt DESC) */}
          <div className="space-y-3 border-t pt-5">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <h3 className="text-sm font-bold text-muted-foreground">
                {t('followUps.listCompletedHeading', { count: filteredCompleted.length })}
              </h3>
            </div>
            {filteredCompleted.length === 0 ? (
              <div className="p-4 border rounded-xl text-center text-xs text-muted-foreground bg-muted/20">
                {t('followUps.listCompletedEmpty')}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 opacity-85">
                {filteredCompleted.map((item) => renderCard(item, 'completed'))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* QUICK COMPLETE MODAL */}
      {completeModalItem && (
        <Dialog open={!!completeModalItem} onOpenChange={() => setCompleteModalItem(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>{t('followUps.completeModalTitle')}</span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('followUps.completeModalDesc', {
                  name: completeModalItem.lead?.customer?.firstName || t('followUps.valuedClient'),
                  code: completeModalItem.lead?.leadCode || '',
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">
                  {t('followUps.interactionOutcome')}
                </label>
                <Select value={completeOutcome} onValueChange={(val) => setCompleteOutcome(val || 'INTERESTED')}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INTERESTED">{t('followUps.outcomes.interested')}</SelectItem>
                    <SelectItem value="CALLBACK_REQUESTED">
                      {t('followUps.outcomes.callbackRequested')}
                    </SelectItem>
                    <SelectItem value="MET">{t('followUps.outcomes.met')}</SelectItem>
                    <SelectItem value="NO_ANSWER">{t('followUps.outcomes.noAnswer')}</SelectItem>
                    <SelectItem value="NOT_INTERESTED">{t('followUps.outcomes.notInterested')}</SelectItem>
                    <SelectItem value="OTHER">{t('followUps.outcomes.other')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">
                  {t('followUps.discussionNotesLabel')}
                </label>
                <Textarea
                  rows={3}
                  placeholder={t('followUps.discussionNotesPlaceholder')}
                  value={completeNotes}
                  onChange={(e) => setCompleteNotes(e.target.value)}
                  className="text-xs resize-none"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setCompleteModalItem(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                disabled={isCompleting}
                onClick={() => handleQuickComplete(completeModalItem, completeOutcome, completeNotes)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5"
              >
                {isCompleting ? <RotateCcw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{t('leads.markCompleted')}</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* RESCHEDULE MODAL */}
      {rescheduleModalItem && (
        <Dialog open={!!rescheduleModalItem} onOpenChange={() => setRescheduleModalItem(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-primary" />
                <span>{t('followUps.rescheduleModalTitle')}</span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('followUps.rescheduleModalDesc', {
                  name: rescheduleModalItem.lead?.customer?.firstName || t('followUps.valuedClient'),
                  code: rescheduleModalItem.lead?.leadCode || '',
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">{t('followUps.newDateTime')}</label>
                <Input
                  type="datetime-local"
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">
                  {t('followUps.rescheduleReason')}
                </label>
                <Input
                  placeholder={t('followUps.rescheduleReasonPlaceholder')}
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  className="text-xs h-9"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setRescheduleModalItem(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                disabled={isRescheduling || !rescheduleDate}
                onClick={handleRescheduleSubmit}
                className="font-semibold gap-1.5"
              >
                {isRescheduling ? <RotateCcw className="w-3.5 h-3.5 animate-spin" /> : <Calendar className="w-3.5 h-3.5" />}
                <span>{t('followUps.confirmReschedule')}</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

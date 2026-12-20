'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Plus,
  Edit,
  Trash2,
  UserCheck,
  ArrowRight,
  Filter,
  Eye,
  Phone,
  MessageCircle,
  MapPin,
  Calendar,
  Clock,
  Search,
  IndianRupee,
  Mail,
  User,
  Sparkles,
  FileText,
  X,
} from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { deleteInquiry } from '@/actions/inquiry.actions';
import { createLeadFromInquiry } from '@/actions/lead.actions';
import { InquiryForm } from '@/features/inquiries/components/InquiryForm';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { generateWhatsAppLink } from '@/utils/whatsapp.utils';
import {
  extractCampaignHint,
  formatInquiryBudgetDisplay,
  getVisibleInquiryNotes,
  parseInquiryBudgetAmount,
} from '@/lib/utils/inquiry-budget';

function getSourceBadgeStyle(sourceName?: string | null) {
  if (!sourceName) {
    return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
  const lower = sourceName.toLowerCase();
  if (lower.includes('instagram') || lower.includes('insta')) {
    return 'bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300 border-pink-200 dark:border-pink-800';
  }
  if (lower.includes('facebook') || lower.includes('fb') || lower.includes('meta')) {
    return 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border-blue-200 dark:border-blue-800';
  }
  if (lower.includes('google') || lower.includes('search') || lower.includes('ad')) {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
  }
  if (lower.includes('whatsapp')) {
    return 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300 border-green-200 dark:border-green-800';
  }
  if (lower.includes('storefront') || lower.includes('website') || lower.includes('portal') || lower.includes('web')) {
    return 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300 border-sky-200 dark:border-sky-800';
  }
  if (lower.includes('referral') || lower.includes('word') || lower.includes('client')) {
    return 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 border-amber-200 dark:border-amber-800';
  }
  if (lower.includes('webhook') || lower.includes('api') || lower.includes('zapier') || lower.includes('pabbly')) {
    return 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300 border-purple-200 dark:border-purple-800';
  }
  return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toUtcDayStartMs(input: Date | string): number | null {
  const parsed = input instanceof Date ? input : new Date(input);
  const ts = parsed.getTime();
  if (Number.isNaN(ts)) return null;
  return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
}

function getRelativeReceivedLabel(
  dateInput: Date | string | null | undefined,
  referenceDayStartMs: number
): { dateLabel: string; relativeLabel: string; isRecent: boolean } {
  if (!dateInput) {
    return { dateLabel: '—', relativeLabel: '', isRecent: false };
  }
  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) {
    return { dateLabel: '—', relativeLabel: '', isRecent: false };
  }
  const dateLabel = format(parsed, 'dd MMM');
  const dayMs = toUtcDayStartMs(parsed);
  if (dayMs === null) {
    return { dateLabel, relativeLabel: '', isRecent: false };
  }
  const diffDays = Math.round((referenceDayStartMs - dayMs) / MS_PER_DAY);
  if (diffDays <= 0) return { dateLabel, relativeLabel: 'Today', isRecent: true };
  if (diffDays === 1) return { dateLabel, relativeLabel: 'Yesterday', isRecent: true };
  if (diffDays <= 7) return { dateLabel, relativeLabel: `${diffDays}d ago`, isRecent: false };
  return { dateLabel, relativeLabel: format(parsed, 'yyyy'), isRecent: false };
}

function getEventUrgencyBadge(
  eventDateInput: Date | string | null | undefined,
  referenceDayStartMs: number
): { label: string; className: string } | null {
  if (!eventDateInput) return null;
  const eventDayMs = toUtcDayStartMs(eventDateInput);
  if (eventDayMs === null) return null;
  const diffDays = Math.round((eventDayMs - referenceDayStartMs) / MS_PER_DAY);
  if (diffDays < 0) {
    return {
      label: 'Past date',
      className:
        'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-800',
    };
  }
  if (diffDays === 0) {
    return {
      label: 'Today',
      className:
        'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800',
    };
  }
  if (diffDays <= 7) {
    return {
      label: `In ${diffDays}d`,
      className:
        'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return null;
}

function getDisplayClientName(item: SerializedInquiry): string {
  return (
    item.name ||
    [item.firstName, item.lastName].filter(Boolean).join(' ').trim() ||
    [item.customer?.firstName, item.customer?.lastName].filter(Boolean).join(' ').trim() ||
    item.customer?.name ||
    item.customerName ||
    'Unknown Client'
  );
}

function getDisplayPhone(item: SerializedInquiry): string {
  return (item.phone || item.customer?.phone || '').trim();
}

function getDisplayWhatsapp(item: SerializedInquiry): string {
  return (item.whatsapp || item.customer?.whatsapp || item.phone || item.customer?.phone || '').trim();
}

function getDisplayEmail(item: SerializedInquiry): string {
  return (item.email || item.customer?.email || '').trim();
}

function getTelHref(phone: string): string {
  const cleaned = phone.replace(/[^+\d]/g, '');
  return `tel:${cleaned || phone}`;
}

function buildInquiryWhatsAppHref(item: SerializedInquiry): string {
  const waPhone = getDisplayWhatsapp(item);
  const name = getDisplayClientName(item).split(' ')[0] || 'there';
  const eventPart = item.eventType ? ` for your ${item.eventType}` : '';
  const datePart = item.eventDate
    ? ` on ${format(new Date(item.eventDate), 'dd MMM yyyy')}`
    : '';
  const message = `Hi ${name}, thank you for reaching out${eventPart}${datePart}! We'd love to share our packages and check availability for your date.`;
  return generateWhatsAppLink(waPhone, message);
}

export interface SerializedInquiry {
  id: string;
  tenantId: string;
  branchId: string;
  inquiryCode: string;
  customerId?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  venue?: string | null;
  source?: string | null;
  inquiryDate: Date | string;
  createdAt?: Date | string;
  eventDate?: Date | string | null;
  eventType?: string | null;
  preferredContactTime?: string | null;
  budgetRange?: string | null;
  budget?: number | null;
  leadSourceId?: string | null;
  assignedToId?: string | null;
  priority: string;
  status: string;
  notes?: string | null;
  customer?: any;
  leadSource?: any;
  assignedTo?: any;
  lead?: {
    id: string;
    leadCode: string;
    expectedRevenue?: number | null;
    status: string;
    [key: string]: any;
  } | null;
  [key: string]: any;
}

export interface InquiryClientProps {
  initialData: SerializedInquiry[];
  leadSources: Array<{ id: string; name: string }>;
  users: Array<{ id: string; name: string; email: string }>;
  currentUserId?: string;
  referenceNowIso: string;
}

export function InquiryClient({
  initialData,
  leadSources,
  users,
  currentUserId,
  referenceNowIso,
}: InquiryClientProps) {
  const [data, setData] = React.useState<SerializedInquiry[]>(initialData);
  const [prevInitialData, setPrevInitialData] = React.useState(initialData);
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);
  const [selectedInquiry, setSelectedInquiry] = React.useState<SerializedInquiry | null>(null);
  const [quickViewInquiry, setQuickViewInquiry] = React.useState<SerializedInquiry | null>(null);
  const [viewFilter, setViewFilter] = React.useState<'active' | 'all'>('active');
  const [selectedSourceId, setSelectedSourceId] = React.useState<string>('all');
  const [searchQuery, setSearchQuery] = React.useState<string>('');
  const [sortOrder, setSortOrder] = React.useState<'newest' | 'budget_desc' | 'budget_asc'>('newest');
  const [convertingId, setConvertingId] = React.useState<string | null>(null);
  const router = useRouter();

  if (initialData !== prevInitialData) {
    setPrevInitialData(initialData);
    setData(initialData);
  }

  const referenceDayStartMs = React.useMemo(() => {
    return toUtcDayStartMs(referenceNowIso) ?? 0;
  }, [referenceNowIso]);

  const handleConvertToLead = async (inquiryId: string) => {
    if (
      !confirm(
        'Convert this inquiry into a Lead? This will create a sales pipeline record (with budget, venue & notes preserved) and archive the inquiry.'
      )
    ) {
      return;
    }

    setConvertingId(inquiryId);
    try {
      const res = await createLeadFromInquiry(inquiryId, {});
      if (res.success) {
        toast.success('Inquiry successfully converted to Lead!');
        setData((prev) =>
          prev.map((item) =>
            item.id === inquiryId ? { ...item, status: 'CONVERTED', lead: res.lead } : item
          )
        );
        if (quickViewInquiry?.id === inquiryId) {
          setQuickViewInquiry((prev) =>
            prev ? { ...prev, status: 'CONVERTED', lead: res.lead } : prev
          );
        }
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to convert inquiry to lead');
      }
    } catch (err: any) {
      toast.error(err.message || 'An error occurred during conversion');
    } finally {
      setConvertingId(null);
    }
  };

  const handleOpenCreate = () => {
    setSelectedInquiry(null);
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (record: SerializedInquiry) => {
    setSelectedInquiry(record);
    setIsDialogOpen(true);
  };

  const handleSuccess = (savedRecord: any) => {
    if (selectedInquiry) {
      setData((prev) => prev.map((item) => (item.id === savedRecord.id ? savedRecord : item)));
      if (quickViewInquiry?.id === savedRecord.id) {
        setQuickViewInquiry(savedRecord);
      }
    } else {
      setData((prev) => [savedRecord, ...prev]);
    }
    setIsDialogOpen(false);
    setSelectedInquiry(null);
    router.refresh();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this inquiry?')) return;
    const res = await deleteInquiry(id);
    if (res.success) {
      toast.success('Inquiry deleted successfully');
      setData((prev) => prev.filter((item) => item.id !== id));
      if (quickViewInquiry?.id === id) {
        setQuickViewInquiry(null);
      }
      router.refresh();
    } else {
      toast.error(res.error || 'Failed to delete');
    }
  };

  const displayedInquiries = React.useMemo(() => {
    let list = data;
    if (viewFilter === 'active') {
      list = list.filter((item) => item.status !== 'CONVERTED');
    }
    if (selectedSourceId !== 'all') {
      if (selectedSourceId === 'direct') {
        list = list.filter((item) => !item.leadSourceId && !item.leadSource);
      } else {
        list = list.filter(
          (item) => item.leadSourceId === selectedSourceId || item.leadSource?.id === selectedSourceId
        );
      }
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((item) => {
        const searchable = [
          item.inquiryCode,
          getDisplayClientName(item),
          getDisplayPhone(item),
          getDisplayWhatsapp(item),
          getDisplayEmail(item),
          item.eventType,
          item.venue,
          item.budgetRange,
          item.leadSource?.name,
          item.source,
          item.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return searchable.includes(q);
      });
    }

    if (sortOrder === 'budget_desc' || sortOrder === 'budget_asc') {
      list = [...list].sort((a, b) => {
        const valA = a.budget ?? parseInquiryBudgetAmount(a.budgetRange, a.notes) ?? -1;
        const valB = b.budget ?? parseInquiryBudgetAmount(b.budgetRange, b.notes) ?? -1;
        if (valA === -1 && valB === -1) return 0;
        if (valA === -1) return 1;
        if (valB === -1) return -1;
        return sortOrder === 'budget_desc' ? valB - valA : valA - valB;
      });
    }

    return list;
  }, [data, viewFilter, selectedSourceId, searchQuery, sortOrder]);

  const activeCount = data.filter((item) => item.status !== 'CONVERTED').length;

  const displaySource =
    selectedSourceId === 'all'
      ? 'All Sources'
      : selectedSourceId === 'direct' || selectedSourceId === 'manual'
      ? 'Direct / Manual'
      : leadSources.find((s) => s.id === selectedSourceId)?.name || 'Filter Source';

  const sourceFilterItems = React.useMemo(
    () => [
      { value: 'all', label: 'All Sources' },
      { value: 'direct', label: 'Direct / Manual' },
      ...leadSources.map((s) => ({ value: s.id, label: s.name })),
    ],
    [leadSources]
  );

  const sortItems = [
    { value: 'newest', label: 'Sort: Newest' },
    { value: 'budget_desc', label: 'Budget: High → Low' },
    { value: 'budget_asc', label: 'Budget: Low → High' },
  ];

  const displaySortLabel =
    sortItems.find((s) => s.value === sortOrder)?.label || 'Sort: Newest';

  const renderPriorityBadge = (priority: string) => (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
        priority === 'HIGH'
          ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
          : priority === 'LOW'
          ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
      }`}
    >
      {priority}
    </span>
  );

  const renderStatusBadge = (status: string) =>
    status === 'CONVERTED' ? (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
        <UserCheck className="w-3 h-3 mr-1" />
        CONVERTED
      </span>
    ) : (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-muted text-muted-foreground">
        {status}
      </span>
    );

  return (
    <div className="space-y-4">
      {/* Header controls: Filter tabs, Search, Source, Sort, and New Inquiry CTA */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center space-x-1 border rounded-lg p-1 bg-muted/40">
            <Button
              type="button"
              variant={viewFilter === 'active' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewFilter('active')}
              className="text-xs h-8 font-medium"
            >
              Active Inquiries
              <span className="ml-1.5 px-1.5 py-0.2 bg-background/80 rounded-full text-xs font-semibold">
                {activeCount}
              </span>
            </Button>
            <Button
              type="button"
              variant={viewFilter === 'all' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewFilter('all')}
              className="text-xs h-8 font-medium"
            >
              All Inquiries
              <span className="ml-1.5 px-1.5 py-0.2 bg-background/80 rounded-full text-xs font-semibold">
                {data.length}
              </span>
            </Button>
          </div>

          <div className="relative w-full sm:w-[220px]">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search client, venue, notes..."
              className="h-9 pl-8 pr-7 text-xs bg-background"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <Select
            value={selectedSourceId}
            onValueChange={(val) => setSelectedSourceId(val || 'all')}
            items={sourceFilterItems}
          >
            <SelectTrigger className="w-[155px] h-9 text-xs bg-background">
              <Filter className="w-3.5 h-3.5 mr-1 text-muted-foreground shrink-0" />
              <SelectValue placeholder="All Sources">{displaySource}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Sources</SelectItem>
              <SelectItem value="direct">Direct / Manual</SelectItem>
              {leadSources.map((source) => (
                <SelectItem key={source.id} value={source.id}>
                  {source.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={sortOrder}
            onValueChange={(val) =>
              setSortOrder((val as 'newest' | 'budget_desc' | 'budget_asc') || 'newest')
            }
            items={sortItems}
          >
            <SelectTrigger className="w-[155px] h-9 text-xs bg-background">
              <IndianRupee className="w-3.5 h-3.5 mr-1 text-muted-foreground shrink-0" />
              <SelectValue placeholder="Sort">{displaySortLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sortItems.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button onClick={handleOpenCreate} className="shrink-0">
          <Plus className="w-4 h-4 mr-2" /> New Inquiry
        </Button>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="space-y-3 md:hidden">
        {displayedInquiries.length === 0 && (
          <div className="border rounded-lg p-6 text-center text-sm text-muted-foreground bg-card">
            {searchQuery
              ? 'No inquiries matched your search.'
              : viewFilter === 'active'
              ? 'No active inquiries found. All inquiries have been processed or converted.'
              : 'No inquiries found.'}
          </div>
        )}
        {displayedInquiries.map((item) => {
          const clientName = getDisplayClientName(item);
          const phone = getDisplayPhone(item);
          const whatsapp = getDisplayWhatsapp(item);
          const budgetDisplay = formatInquiryBudgetDisplay(item);
          const received = getRelativeReceivedLabel(
            item.createdAt || item.inquiryDate,
            referenceDayStartMs
          );
          const urgency = getEventUrgencyBadge(item.eventDate, referenceDayStartMs);
          const notePreview = getVisibleInquiryNotes(item.notes);

          return (
            <div key={item.id} className="border rounded-lg p-4 bg-card space-y-3 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-muted-foreground">
                      {item.inquiryCode}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      • {received.dateLabel}
                      {received.relativeLabel ? ` (${received.relativeLabel})` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickViewInquiry(item)}
                    className="font-semibold text-base text-left hover:underline truncate block mt-0.5"
                  >
                    {clientName}
                  </button>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  {budgetDisplay && (
                    <div className="text-sm font-bold text-foreground">{budgetDisplay}</div>
                  )}
                  <div>{renderPriorityBadge(item.priority)}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <Badge
                  variant="outline"
                  className={`font-medium text-[11px] px-2 py-0 border ${getSourceBadgeStyle(
                    item.leadSource?.name || item.source
                  )}`}
                >
                  {item.leadSource?.name || item.source || 'Direct / Manual'}
                </Badge>
                {renderStatusBadge(item.status)}
                {urgency && (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${urgency.className}`}
                  >
                    {urgency.label}
                  </span>
                )}
              </div>

              <div className="text-xs text-muted-foreground space-y-1">
                <div className="flex items-center gap-1.5 text-foreground font-medium">
                  <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <span>{item.eventType || 'Unspecified'}</span>
                  <span>•</span>
                  <span>
                    {item.eventDate ? format(new Date(item.eventDate), 'dd MMM yyyy') : 'Date not set'}
                  </span>
                </div>
                {item.venue && (
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.venue}</span>
                  </div>
                )}
                {notePreview && (
                  <p className="line-clamp-2 text-muted-foreground/90 italic">
                    &ldquo;{notePreview}&rdquo;
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t">
                <div className="flex items-center gap-1.5">
                  {phone && (
                    <a
                      href={getTelHref(phone)}
                      className="inline-flex items-center gap-1 px-2.5 h-8 rounded-md border text-xs font-medium hover:bg-muted"
                    >
                      <Phone className="w-3.5 h-3.5 text-sky-600" />
                      Call
                    </a>
                  )}
                  {whatsapp && (
                    <a
                      href={buildInquiryWhatsAppHref(item)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 h-8 rounded-md border border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 text-xs font-medium dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setQuickViewInquiry(item)}
                    title="Quick View Details"
                  >
                    <Eye className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => handleOpenEdit(item)}
                    title="Edit Inquiry"
                  >
                    <Edit className="w-4 h-4 text-blue-500" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => handleDelete(item.id)}
                    title="Delete Inquiry"
                  >
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </Button>
                </div>
              </div>

              {item.status !== 'CONVERTED' && !item.lead ? (
                <Button
                  size="sm"
                  onClick={() => handleConvertToLead(item.id)}
                  disabled={convertingId === item.id}
                  className="w-full h-8 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <UserCheck className="w-3.5 h-3.5 mr-1.5" />
                  {convertingId === item.id ? 'Converting...' : 'Convert to Lead'}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => router.push('/leads')}
                  className="w-full h-8 text-xs"
                >
                  View Lead <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop 7-Column Table (1280px–1366px friendly, zero horizontal clipping) */}
      <div className="hidden md:block border rounded-lg overflow-hidden bg-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/30">
              <TableHead className="w-[105px]">Code &amp; Rcvd</TableHead>
              <TableHead className="min-w-[205px]">Customer &amp; Contact</TableHead>
              <TableHead className="min-w-[230px]">Event, Date &amp; Venue</TableHead>
              <TableHead className="w-[125px]">Budget</TableHead>
              <TableHead className="w-[145px]">Source</TableHead>
              <TableHead className="w-[115px]">Status &amp; Prio</TableHead>
              <TableHead className="w-[215px] text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayedInquiries.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                  {searchQuery
                    ? 'No inquiries matched your search criteria.'
                    : viewFilter === 'active'
                    ? 'No active inquiries found. All inquiries have been processed or converted.'
                    : 'No inquiries found.'}
                </TableCell>
              </TableRow>
            )}
            {displayedInquiries.map((item) => {
              const clientName = getDisplayClientName(item);
              const phone = getDisplayPhone(item);
              const whatsapp = getDisplayWhatsapp(item);
              const email = getDisplayEmail(item);
              const budgetDisplay = formatInquiryBudgetDisplay(item);
              const received = getRelativeReceivedLabel(
                item.createdAt || item.inquiryDate,
                referenceDayStartMs
              );
              const urgency = getEventUrgencyBadge(item.eventDate, referenceDayStartMs);
              const campaignHint = extractCampaignHint(item.notes);
              const notePreview = getVisibleInquiryNotes(item.notes);
              const hasDistinctWa = Boolean(whatsapp && phone && whatsapp !== phone);

              return (
                <TableRow key={item.id} className="align-top hover:bg-muted/20">
                  {/* 1. Code & Received */}
                  <TableCell className="py-3">
                    <div className="font-mono text-xs font-semibold text-foreground">
                      {item.inquiryCode}
                    </div>
                    <div className="mt-1 flex flex-col gap-0.5 text-[11px] text-muted-foreground">
                      <span>{received.dateLabel}</span>
                      {received.relativeLabel && (
                        <span
                          className={`inline-flex w-fit items-center rounded px-1.5 py-0 text-[10px] font-medium ${
                            received.isRecent
                              ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {received.relativeLabel}
                        </span>
                      )}
                    </div>
                  </TableCell>

                  {/* 2. Customer & Contact */}
                  <TableCell className="py-3">
                    <button
                      type="button"
                      onClick={() => setQuickViewInquiry(item)}
                      className="font-semibold text-sm text-left hover:underline text-foreground block max-w-[200px] truncate"
                      title={clientName}
                    >
                      {clientName}
                    </button>

                    <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-medium tabular-nums text-foreground/90">
                        {phone || '—'}
                      </span>
                      {phone && (
                        <a
                          href={getTelHref(phone)}
                          title={`Call ${phone}`}
                          className="inline-flex items-center justify-center h-6 w-6 rounded border bg-background hover:bg-muted text-sky-600 transition-colors"
                        >
                          <Phone className="w-3 h-3" />
                        </a>
                      )}
                      {whatsapp && (
                        <a
                          href={buildInquiryWhatsAppHref(item)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`WhatsApp ${whatsapp}`}
                          className="inline-flex items-center justify-center h-6 w-6 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 transition-colors"
                        >
                          <MessageCircle className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    {hasDistinctWa && (
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                        WA: {whatsapp}
                      </div>
                    )}
                    {email && (
                      <div
                        className="text-[11px] text-muted-foreground truncate max-w-[200px] mt-0.5"
                        title={email}
                      >
                        {email}
                      </div>
                    )}
                    {item.assignedTo?.name && (
                      <div className="text-[11px] text-muted-foreground/80 mt-0.5 flex items-center gap-1">
                        <User className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[175px]">{item.assignedTo.name}</span>
                      </div>
                    )}
                  </TableCell>

                  {/* 3. Event, Date, Venue & Notes Preview */}
                  <TableCell className="py-3 max-w-[270px]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-medium text-sm text-foreground">
                        {item.eventType || 'Unspecified'}
                      </span>
                      {urgency && (
                        <span
                          className={`inline-flex items-center px-1.5 py-0 rounded text-[10px] font-semibold border ${urgency.className}`}
                        >
                          {urgency.label}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                      <span>
                        {item.eventDate
                          ? format(new Date(item.eventDate), 'dd MMM yyyy')
                          : 'Date not set'}
                      </span>
                      {item.preferredContactTime && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground/80">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span className="truncate max-w-[115px]">
                            {item.preferredContactTime}
                          </span>
                        </span>
                      )}
                    </div>

                    {item.venue && (
                      <div
                        className="text-xs text-foreground/80 mt-1 flex items-center gap-1"
                        title={item.venue}
                      >
                        <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                        <span className="truncate max-w-[235px]">{item.venue}</span>
                      </div>
                    )}

                    {notePreview && (
                      <button
                        type="button"
                        onClick={() => setQuickViewInquiry(item)}
                        className="mt-1 text-[11px] text-muted-foreground hover:text-foreground text-left truncate block max-w-[250px] italic"
                        title={notePreview}
                      >
                        &ldquo;{notePreview}&rdquo;
                      </button>
                    )}
                  </TableCell>

                  {/* 4. Budget */}
                  <TableCell className="py-3">
                    {budgetDisplay ? (
                      <span className="font-semibold text-sm text-foreground whitespace-nowrap">
                        {budgetDisplay}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>

                  {/* 5. Source & Campaign hint */}
                  <TableCell className="py-3">
                    <Badge
                      variant="outline"
                      title={campaignHint || undefined}
                      className={`font-medium text-xs px-2 py-0.5 border whitespace-nowrap ${getSourceBadgeStyle(
                        item.leadSource?.name || item.source
                      )}`}
                    >
                      {item.leadSource?.name || item.source || 'Direct / Manual'}
                    </Badge>
                    {campaignHint && (
                      <div
                        className="mt-1 text-[10px] text-muted-foreground truncate max-w-[135px] flex items-center gap-1"
                        title={campaignHint}
                      >
                        <Sparkles className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{campaignHint}</span>
                      </div>
                    )}
                  </TableCell>

                  {/* 6. Status & Priority */}
                  <TableCell className="py-3">
                    <div className="flex flex-col items-start gap-1">
                      {renderStatusBadge(item.status)}
                      {renderPriorityBadge(item.priority)}
                    </div>
                  </TableCell>

                  {/* 7. Actions */}
                  <TableCell className="py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {item.status !== 'CONVERTED' && !item.lead ? (
                        <Button
                          size="sm"
                          onClick={() => handleConvertToLead(item.id)}
                          disabled={convertingId === item.id}
                          className="h-8 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs px-2.5"
                        >
                          <UserCheck className="w-3.5 h-3.5 mr-1" />
                          {convertingId === item.id ? 'Converting...' : 'Convert'}
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => router.push('/leads')}
                          className="h-8 text-xs text-muted-foreground hover:text-foreground px-2"
                        >
                          Lead <ArrowRight className="w-3 h-3 ml-1" />
                        </Button>
                      )}

                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setQuickViewInquiry(item)}
                        title="Quick View Inquiry"
                      >
                        <Eye className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleOpenEdit(item)}
                        title="Edit Inquiry"
                      >
                        <Edit className="w-4 h-4 text-blue-500" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleDelete(item.id)}
                        title="Delete Inquiry"
                      >
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Create / Edit Inquiry Modal */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedInquiry ? 'Edit' : 'New'} Inquiry</DialogTitle>
          </DialogHeader>
          <InquiryForm
            key={selectedInquiry?.id || 'new'}
            initialData={selectedInquiry}
            leadSources={leadSources}
            users={users}
            currentUserId={currentUserId}
            onSuccess={handleSuccess}
            onCancel={() => setIsDialogOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Quick View Inquiry Detail Modal */}
      <Dialog
        open={Boolean(quickViewInquiry)}
        onOpenChange={(open) => {
          if (!open) setQuickViewInquiry(null);
        }}
      >
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          {quickViewInquiry && (() => {
            const qClient = getDisplayClientName(quickViewInquiry);
            const qPhone = getDisplayPhone(quickViewInquiry);
            const qWhatsapp = getDisplayWhatsapp(quickViewInquiry);
            const qEmail = getDisplayEmail(quickViewInquiry);
            const qBudget = formatInquiryBudgetDisplay(quickViewInquiry);
            const qUrgency = getEventUrgencyBadge(
              quickViewInquiry.eventDate,
              referenceDayStartMs
            );
            const qReceived = getRelativeReceivedLabel(
              quickViewInquiry.createdAt || quickViewInquiry.inquiryDate,
              referenceDayStartMs
            );

            return (
              <>
                <DialogHeader>
                  <div className="flex items-start justify-between gap-3 pr-6">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-muted">
                          {quickViewInquiry.inquiryCode}
                        </span>
                        {renderStatusBadge(quickViewInquiry.status)}
                        {renderPriorityBadge(quickViewInquiry.priority)}
                      </div>
                      <DialogTitle className="text-xl">{qClient}</DialogTitle>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Received {qReceived.dateLabel}
                        {qReceived.relativeLabel ? ` (${qReceived.relativeLabel})` : ''}
                        {quickViewInquiry.createdAt
                          ? ` at ${format(new Date(quickViewInquiry.createdAt), 'hh:mm a')}`
                          : ''}
                      </p>
                    </div>
                  </div>
                </DialogHeader>

                <div className="space-y-4 text-sm pt-2">
                  {/* Contact Info */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border p-3 bg-muted/20">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Phone
                      </div>
                      <div className="font-medium mt-0.5 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-sky-600" />
                        <span>{qPhone || '—'}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        WhatsApp
                      </div>
                      <div className="font-medium mt-0.5 flex items-center gap-1.5">
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{qWhatsapp || '—'}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Email
                      </div>
                      <div className="font-medium mt-0.5 flex items-center gap-1.5 break-all">
                        <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span>{qEmail || '—'}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Preferred Contact Time
                      </div>
                      <div className="font-medium mt-0.5 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span>{quickViewInquiry.preferredContactTime || '—'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Event & Budget */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border p-3">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Event Type
                      </div>
                      <div className="font-medium mt-0.5">
                        {quickViewInquiry.eventType || 'Unspecified'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Event Date
                      </div>
                      <div className="font-medium mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>
                          {quickViewInquiry.eventDate
                            ? format(new Date(quickViewInquiry.eventDate), 'PPP')
                            : 'Not set'}
                        </span>
                        {qUrgency && (
                          <span
                            className={`inline-flex items-center px-1.5 py-0 rounded text-[10px] font-semibold border ${qUrgency.className}`}
                          >
                            {qUrgency.label}
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Venue / City
                      </div>
                      <div className="font-medium mt-0.5 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span>{quickViewInquiry.venue || 'Not specified'}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Estimated Budget
                      </div>
                      <div className="font-bold text-base mt-0.5 text-foreground">
                        {qBudget || 'Not provided'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Lead Source
                      </div>
                      <div className="mt-1">
                        <Badge
                          variant="outline"
                          className={`font-medium text-xs px-2 py-0.5 border ${getSourceBadgeStyle(
                            quickViewInquiry.leadSource?.name || quickViewInquiry.source
                          )}`}
                        >
                          {quickViewInquiry.leadSource?.name ||
                            quickViewInquiry.source ||
                            'Direct / Manual'}
                        </Badge>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Assigned Executive
                      </div>
                      <div className="font-medium mt-0.5">
                        {quickViewInquiry.assignedTo?.name || 'Unassigned'}
                      </div>
                    </div>
                  </div>

                  {/* Full Notes */}
                  <div className="rounded-lg border p-3 bg-muted/10">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-1.5 mb-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      Notes &amp; Inquiry Message
                    </div>
                    <p className="text-sm whitespace-pre-wrap text-foreground/90 leading-relaxed">
                      {quickViewInquiry.notes?.trim() || 'No notes recorded for this inquiry.'}
                    </p>
                  </div>

                  {/* Footer Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                    <div className="flex items-center gap-2">
                      {qPhone && (
                        <a
                          href={getTelHref(qPhone)}
                          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-md border text-xs font-medium hover:bg-muted"
                        >
                          <Phone className="w-3.5 h-3.5 text-sky-600" />
                          Call Client
                        </a>
                      )}
                      {qWhatsapp && (
                        <a
                          href={buildInquiryWhatsAppHref(quickViewInquiry)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const target = quickViewInquiry;
                          setQuickViewInquiry(null);
                          handleOpenEdit(target);
                        }}
                      >
                        <Edit className="w-3.5 h-3.5 mr-1.5" />
                        Edit
                      </Button>

                      {quickViewInquiry.status !== 'CONVERTED' && !quickViewInquiry.lead ? (
                        <Button
                          size="sm"
                          onClick={() => handleConvertToLead(quickViewInquiry.id)}
                          disabled={convertingId === quickViewInquiry.id}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          <UserCheck className="w-3.5 h-3.5 mr-1.5" />
                          {convertingId === quickViewInquiry.id
                            ? 'Converting...'
                            : 'Convert to Lead'}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => router.push('/leads')}
                        >
                          Open Lead <ArrowRight className="w-3.5 h-3.5 ml-1" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

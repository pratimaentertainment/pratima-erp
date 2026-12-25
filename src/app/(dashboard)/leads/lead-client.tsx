'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Edit,
  Trash2,
  Phone,
  MessageSquare,
  CheckCircle2,
  FileText,
  LayoutList,
  Columns3,
  Search,
  Clock,
  Calendar,
  Tag,
  User as UserIcon,
  GripVertical,
  Sparkles,
  X,
  Share2,
} from 'lucide-react';
import { TransferLeadModal, type LeadForTransfer } from '@/components/features/franchise/TransferLeadModal';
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
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { updateLead, deleteLead, confirmLeadBooking } from '@/actions/lead.actions';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { useTranslation } from '@/providers/i18n-context';
import type { TranslationKey } from '@/lib/i18n/types';

type LeadStatusType = 'NEW' | 'QUALIFIED' | 'QUOTATION_SENT' | 'NEGOTIATION' | 'WON' | 'LOST';

interface KanbanStage {
  key: LeadStatusType;
  labelKey: TranslationKey;
  dotColor: string;
  badgeBg: string;
  badgeText: string;
  headerBorder: string;
  columnBg: string;
}

const KANBAN_STAGES: KanbanStage[] = [
  {
    key: 'NEW',
    labelKey: 'leads.stages.newLead',
    dotColor: 'bg-blue-500',
    badgeBg: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
    badgeText: 'text-blue-700 dark:text-blue-300',
    headerBorder: 'border-t-blue-500',
    columnBg: 'bg-slate-50/60 dark:bg-slate-900/30',
  },
  {
    key: 'QUALIFIED',
    labelKey: 'leads.stages.qualified',
    dotColor: 'bg-indigo-500',
    badgeBg: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
    badgeText: 'text-indigo-700 dark:text-indigo-300',
    headerBorder: 'border-t-indigo-500',
    columnBg: 'bg-slate-50/60 dark:bg-slate-900/30',
  },
  {
    key: 'QUOTATION_SENT',
    labelKey: 'leads.stages.quotationSent',
    dotColor: 'bg-purple-500',
    badgeBg: 'bg-purple-500/10 text-purple-700 dark:text-purple-300',
    badgeText: 'text-purple-700 dark:text-purple-300',
    headerBorder: 'border-t-purple-500',
    columnBg: 'bg-slate-50/60 dark:bg-slate-900/30',
  },
  {
    key: 'NEGOTIATION',
    labelKey: 'leads.stages.negotiation',
    dotColor: 'bg-amber-500',
    badgeBg: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    badgeText: 'text-amber-700 dark:text-amber-300',
    headerBorder: 'border-t-amber-500',
    columnBg: 'bg-slate-50/60 dark:bg-slate-900/30',
  },
  {
    key: 'WON',
    labelKey: 'leads.stages.wonBooked',
    dotColor: 'bg-emerald-500',
    badgeBg: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    badgeText: 'text-emerald-700 dark:text-emerald-300',
    headerBorder: 'border-t-emerald-500',
    columnBg: 'bg-slate-50/60 dark:bg-slate-900/30',
  },
  {
    key: 'LOST',
    labelKey: 'leads.stages.lost',
    dotColor: 'bg-rose-500',
    badgeBg: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
    badgeText: 'text-rose-700 dark:text-rose-300',
    headerBorder: 'border-t-rose-500',
    columnBg: 'bg-slate-50/60 dark:bg-slate-900/30',
  },
];

function formatINR(val?: number | string | null): string {
  if (val === null || val === undefined) return '₹0';
  const num = typeof val === 'number' ? val : Number(val);
  if (isNaN(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

function cleanPhoneNumber(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/[^0-9]/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export interface SerializedLead {
  id: string;
  tenantId: string;
  branchId: string;
  leadCode: string;
  customerId: string;
  inquiryId?: string | null;
  packageId?: string | null;
  assignedToId?: string | null;
  status: LeadStatusType;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  probability: number;
  expectedRevenue: number | null;
  expectedBookingDate?: Date | string | null;
  lostReason?: string | null;
  notes?: string | null;
  createdById?: string | null;
  updatedById?: string | null;
  deletedById?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  deletedAt?: Date | string | null;
  customer?: any;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  assignedTo?: any;
  package?: any;
  inquiry?: any;
  quotations?: any[];
  followUps?: any[];
  [key: string]: any;
}

export interface LeadClientProps {
  initialData: SerializedLead[];
  users: any[];
  packages: any[];
  franchisees?: Array<{
    id: string;
    name: string;
    city?: string;
    state?: string;
  }>;
}

export function LeadClient({
  initialData,
  users,
  packages,
  franchisees = [],
}: LeadClientProps) {
  const { t } = useTranslation();
  const [data, setData] = React.useState<SerializedLead[]>(initialData);
  const [viewFilter, setViewFilter] = React.useState<'active' | 'all'>('active');
  const [viewMode, setViewMode] = React.useState<'board' | 'list'>('board');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [transferLead, setTransferLead] = React.useState<LeadForTransfer | null>(null);

  const [prevInitialData, setPrevInitialData] = React.useState<SerializedLead[]>(initialData);
  if (initialData !== prevInitialData) {
    setPrevInitialData(initialData);
    setData(initialData);
  }

  // Drag and Drop State
  const [draggedLeadId, setDraggedLeadId] = React.useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = React.useState<LeadStatusType | null>(null);

  // Dialog State
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formData, setFormData] = React.useState<Record<string, any>>({});
  const [loading, setLoading] = React.useState(false);

  const activeLeadsCount = React.useMemo(
    () => data.filter((item) => item.status !== 'WON' && (item.status as string) !== 'CONVERTED').length,
    [data]
  );

  // View Filter + Search Filter
  const filteredData = React.useMemo(() => {
    let list = data;
    if (viewFilter === 'active') {
      list = list.filter((item) => item.status !== 'WON' && (item.status as string) !== 'CONVERTED');
    }
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter((item) => {
      const customerName = [item.customer?.firstName, item.customer?.lastName]
        .filter(Boolean)
        .join(' ')
        .trim() || item.customer?.name || item.customerName || '';
      const phone = item.customer?.phone || item.customerPhone || '';
      const email = item.customer?.email || '';
      const leadCode = item.leadCode || '';
      const pkgName = item.package?.name || '';
      const assignedName = item.assignedTo?.name || '';

      return (
        leadCode.toLowerCase().includes(q) ||
        customerName.toLowerCase().includes(q) ||
        phone.toLowerCase().includes(q) ||
        email.toLowerCase().includes(q) ||
        pkgName.toLowerCase().includes(q) ||
        assignedName.toLowerCase().includes(q)
      );
    });
  }, [data, viewFilter, searchQuery]);

  // Overall Pipeline Stats
  const totalPipelineRevenue = React.useMemo(() => {
    return data
      .filter((l) => l.status !== 'WON' && (l.status as string) !== 'CONVERTED')
      .reduce((acc, curr) => acc + (Number(curr.expectedRevenue) || 0), 0);
  }, [data]);

  const wonRevenue = React.useMemo(() => {
    return data
      .filter((l) => l.status === 'WON')
      .reduce((acc, curr) => acc + (Number(curr.expectedRevenue) || 0), 0);
  }, [data]);

  // Drag & Drop Handlers
  const handleDragStart = (e: React.DragEvent, leadId: string) => {
    e.dataTransfer.setData('text/plain', leadId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggedLeadId(leadId);
  };

  const handleDragOver = (e: React.DragEvent, status: LeadStatusType) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColumn !== status) {
      setDragOverColumn(status);
    }
  };

  const handleDragLeave = (e: React.DragEvent, status: LeadStatusType) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      if (dragOverColumn === status) {
        setDragOverColumn(null);
      }
    }
  };

  const handleDragEnd = () => {
    setDraggedLeadId(null);
    setDragOverColumn(null);
  };

  const handleDrop = async (e: React.DragEvent, newStatus: LeadStatusType) => {
    e.preventDefault();
    setDragOverColumn(null);
    const leadId = e.dataTransfer.getData('text/plain') || draggedLeadId;
    setDraggedLeadId(null);

    if (!leadId) return;

    const currentLead = data.find((l) => l.id === leadId);
    if (!currentLead || currentLead.status === newStatus) return;

    const previousData = [...data];
    const stageInfo = KANBAN_STAGES.find((s) => s.key === newStatus);

    // 1. Optimistic Update
    setData((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l))
    );

    // 2. Background Server Action Call
    try {
      const res = await updateLead(leadId, { status: newStatus });
      if (res.success) {
        toast.success(
          t('leads.toastMovedStage', {
            code: currentLead.leadCode,
            stage: stageInfo ? t(stageInfo.labelKey) : newStatus,
          })
        );
        if (res.lead) {
          setData((prev) =>
            prev.map((l) =>
              l.id === leadId
                ? {
                    ...l,
                    ...res.lead,
                    customer: res.lead.customer || l.customer,
                    package: res.lead.package || l.package,
                    assignedTo: res.lead.assignedTo || l.assignedTo,
                  }
                : l
            )
          );
        }
      } else {
        // Rollback on server failure
        setData(previousData);
        toast.error(res.error || t('leads.toastMoveFailed'));
      }
    } catch (err: any) {
      // Rollback on network / unexpected error
      setData(previousData);
      toast.error(err.message || t('leads.toastMoveError'));
    }
  };

  // Dialog & Action Handlers
  const handleOpenDialog = (record: any) => {
    setEditingId(record.id);
    setFormData({
      status: record.status,
      priority: record.priority,
      probability: record.probability?.toString() || '50',
      expectedRevenue: record.expectedRevenue?.toString() || '',
      expectedBookingDate: record.expectedBookingDate
        ? format(new Date(record.expectedBookingDate), 'yyyy-MM-dd')
        : '',
      packageId: record.packageId || 'none',
      assignedToId: record.assignedToId || 'none',
      lostReason: record.lostReason || '',
      notes: record.notes || '',
    });
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!editingId) return;
    setLoading(true);
    try {
      const payload = {
        ...formData,
        probability: parseInt(formData.probability || '50', 10),
        expectedRevenue: formData.expectedRevenue ? parseFloat(formData.expectedRevenue) : null,
        expectedBookingDate: formData.expectedBookingDate
          ? new Date(formData.expectedBookingDate)
          : null,
        packageId: formData.packageId === 'none' ? null : formData.packageId,
        assignedToId: formData.assignedToId === 'none' ? null : formData.assignedToId,
      };

      const res = await updateLead(editingId, payload);
      if (res.success) {
        toast.success(t('leads.toastUpdated'));
        setData((prev) =>
          prev.map((item) =>
            item.id === editingId
              ? {
                  ...item,
                  ...res.lead,
                  customer: res.lead.customer || item.customer,
                  package: res.lead.package || item.package,
                  assignedTo: res.lead.assignedTo || item.assignedTo,
                }
              : item
          )
        );
        setIsDialogOpen(false);
      } else {
        toast.error(res.error || t('leads.toastUpdateFailed'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(t('leads.confirmDelete'))) return;
    const res = await deleteLead(id);
    if (res.success) {
      toast.success(t('leads.toastDeleted'));
      setData((prev) => prev.filter((item) => item.id !== id));
    } else {
      toast.error(res.error || t('leads.toastDeleteFailed'));
    }
  };

  const handleConfirmBooking = async (leadId: string) => {
    if (!confirm(t('leads.confirmBookingPrompt'))) {
      return;
    }
    const res = await confirmLeadBooking(leadId);
    if (res.success) {
      toast.success(t('leads.toastBookingConfirmed'));
      setData((prev) =>
        prev.map((item) =>
          item.id === leadId
            ? { ...item, ...res.lead, customer: res.lead.customer || item.customer }
            : item
        )
      );
    } else {
      toast.error(res.error || t('leads.toastBookingFailed'));
    }
  };

  const formatFollowUpStatusLabel = (status?: string) => {
    if (status === 'COMPLETED') return t('common.status.completed');
    if (status === 'RESCHEDULED') return t('dashboard.rescheduled');
    if (status === 'CANCELLED') return t('common.status.cancelled');
    return t('common.status.pending');
  };

  return (
    <div className="space-y-5">
      <div className="flex justify-between items-center mb-1">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('nav.leads')}</h1>
          <p className="text-muted-foreground">{t('leads.subtitle')}</p>
        </div>
      </div>

      {/* Control & Header Toolbar */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center bg-card border rounded-xl p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          {/* Active vs All Filter Tabs */}
          <div className="inline-flex rounded-lg border bg-muted/50 p-1">
            <button
              type="button"
              onClick={() => setViewFilter('active')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                viewFilter === 'active'
                  ? 'bg-background text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span>{t('dashboard.activeLeads')}</span>
              <span className="px-1.5 py-0.2 rounded-full bg-muted text-[11px] font-semibold">
                {activeLeadsCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewFilter('all')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                viewFilter === 'all'
                  ? 'bg-background text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span>{t('leads.allTab')}</span>
              <span className="px-1.5 py-0.2 rounded-full bg-muted text-[11px] font-semibold">
                {data.length}
              </span>
            </button>
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={t('leads.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-8 h-9 text-sm"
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
        </div>

        {/* Stats Summary & View Switcher */}
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
          <div className="hidden lg:flex items-center gap-4 text-xs font-medium border-r pr-4 mr-1">
            <div>
              <span className="text-muted-foreground">{t('leads.activePipeline')} </span>
              <span className="font-semibold text-foreground">{formatINR(totalPipelineRevenue)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">{t('leads.wonLabel')} </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {formatINR(wonRevenue)}
              </span>
            </div>
          </div>

          {/* View Mode Toggle */}
          <div className="inline-flex rounded-lg border bg-muted/50 p-1">
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                viewMode === 'board'
                  ? 'bg-background text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Columns3 className="w-4 h-4" />
              <span>{t('leads.boardView')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-background text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutList className="w-4 h-4" />
              <span>{t('leads.listView')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* KANBAN BOARD VIEW */}
      {viewMode === 'board' && (
        <div className="flex gap-4 overflow-x-auto pb-6 pt-1 items-start min-h-[calc(100vh-280px)] select-none">
          {KANBAN_STAGES.filter((stage) => viewFilter === 'all' || stage.key !== 'WON').map((stage) => {
            const stageLeads = filteredData.filter((l) => l.status === stage.key);
            const stageRevenue = stageLeads.reduce(
              (acc, curr) => acc + (Number(curr.expectedRevenue) || 0),
              0
            );
            const isColumnHovered = dragOverColumn === stage.key;

            return (
              <div
                key={stage.key}
                onDragOver={(e) => handleDragOver(e, stage.key)}
                onDragLeave={(e) => handleDragLeave(e, stage.key)}
                onDrop={(e) => handleDrop(e, stage.key)}
                className={`w-[320px] flex-shrink-0 flex flex-col rounded-xl border bg-card/60 backdrop-blur-xs transition-all duration-200 ${
                  stage.headerBorder
                } border-t-4 ${
                  isColumnHovered
                    ? 'ring-2 ring-primary/40 bg-primary/5 border-primary/50 scale-[1.008]'
                    : 'hover:border-border'
                }`}
              >
                {/* Stage Header */}
                <div className="p-3 border-b bg-card/90 rounded-t-lg flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${stage.dotColor}`} />
                    <h3 className="text-xs font-semibold tracking-tight text-foreground">
                      {t(stage.labelKey)}
                    </h3>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${stage.badgeBg}`}
                    >
                      {stageLeads.length}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-foreground">
                      {formatINR(stageRevenue)}
                    </span>
                  </div>
                </div>

                {/* Cards Container / Drop Zone */}
                <div className="p-2 space-y-3 flex-1 min-h-[480px] max-h-[calc(100vh-320px)] overflow-y-auto">
                  {stageLeads.length === 0 ? (
                    <div
                      className={`h-44 border-2 border-dashed rounded-lg flex flex-col items-center justify-center p-4 text-center transition-colors ${
                        isColumnHovered
                          ? 'border-primary/50 bg-primary/10 text-primary'
                          : 'border-muted-foreground/20 text-muted-foreground/60'
                      }`}
                    >
                      <p className="text-xs font-medium">{t('leads.noLeadsInStage')}</p>
                      <p className="text-[11px] mt-1">{t('leads.dropToUpdateStage')}</p>
                    </div>
                  ) : (
                    stageLeads.map((item) => {
                      const customerName =
                        [item.customer?.firstName, item.customer?.lastName]
                          .filter(Boolean)
                          .join(' ')
                          .trim() ||
                        item.customer?.name ||
                        item.customerName ||
                        t('inquiries.unknownClient');
                      const customerPhone =
                        item.customer?.phone || item.customerPhone || '';
                      const customerEmail =
                        item.customer?.email || item.customerEmail || '';
                      const waCleanPhone = cleanPhoneNumber(customerPhone);
                      const isBeingDragged = draggedLeadId === item.id;

                      // Follow-up snippet resolution
                      const pendingFollowUp = item.followUps?.find(
                        (f: any) => f.status === 'PENDING'
                      );
                      const latestFollowUp = item.followUps?.[0];

                      return (
                        <div
                          key={item.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, item.id)}
                          onDragEnd={handleDragEnd}
                          className={`group rounded-lg border bg-card p-3.5 shadow-xs hover:shadow-md transition-all duration-150 cursor-grab active:cursor-grabbing space-y-3 ${
                            isBeingDragged
                              ? 'opacity-40 scale-[0.98] border-dashed border-primary shadow-none'
                              : 'hover:border-primary/40'
                          }`}
                        >
                          {/* Card Top: Code, Prob Badge, Drag Grip */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <GripVertical className="w-3.5 h-3.5 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors" />
                              <a
                                href={`/leads/${item.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                {item.leadCode}
                              </a>
                            </div>
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                              {t('leads.probBadge', { pct: item.probability || 50 })}
                            </span>
                          </div>

                          {/* Customer Name & Contact */}
                          <div>
                            <h4
                              className="text-sm font-semibold text-foreground truncate"
                              title={customerName}
                            >
                              {customerName}
                            </h4>
                            <div className="text-xs text-muted-foreground truncate mt-0.5">
                              {customerPhone || customerEmail || t('leads.noContactSpecified')}
                            </div>
                          </div>

                          {/* Financials & Package Details */}
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-dashed">
                            <div>
                              <div className="text-[11px] text-muted-foreground font-medium">
                                {t('leads.expectedRevShort')}
                              </div>
                              <div className="text-sm font-bold text-foreground">
                                {formatINR(item.expectedRevenue)}
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1">
                              {item.package?.name && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-secondary text-secondary-foreground max-w-[130px] truncate">
                                  <Tag className="w-2.5 h-2.5 shrink-0" />
                                  <span className="truncate">{item.package.name}</span>
                                </span>
                              )}
                              {item.inquiry?.leadSource?.name && (
                                <span className="inline-flex items-center text-[10px] text-muted-foreground">
                                  <Sparkles className="w-2.5 h-2.5 mr-0.5 shrink-0 text-amber-500" />
                                  {item.inquiry.leadSource.name}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Follow-up / Timeline snippet */}
                          <div className="pt-1">
                            {pendingFollowUp ? (
                              <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 rounded-md">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  {t('leads.nextLabel', {
                                    date: format(new Date(pendingFollowUp.followUpDate), 'dd MMM yyyy'),
                                  })}
                                </span>
                              </div>
                            ) : latestFollowUp ? (
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/60 px-2 py-1 rounded-md">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  {t('leads.lastLabel', {
                                    date: format(new Date(latestFollowUp.followUpDate), 'dd MMM'),
                                  })}{' '}
                                  ({formatFollowUpStatusLabel(latestFollowUp.status)})
                                </span>
                              </div>
                            ) : item.expectedBookingDate ? (
                              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground bg-muted/40 px-2 py-1 rounded-md">
                                <Calendar className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  {t('leads.eventLabel', {
                                    date: format(new Date(item.expectedBookingDate), 'dd MMM yyyy'),
                                  })}
                                </span>
                              </div>
                            ) : item.notes ? (
                              <div className="text-[11px] text-muted-foreground line-clamp-1 italic bg-muted/20 px-2 py-1 rounded-md">
                                &quot;{item.notes}&quot;
                              </div>
                            ) : (
                              <div className="text-[11px] text-muted-foreground/60 italic">
                                {t('leads.noFollowUpScheduled')}
                              </div>
                            )}
                          </div>

                          {/* Executive & Quick Actions Toolbar */}
                          <div className="flex items-center justify-between gap-1 pt-2 border-t">
                            <div
                              className="flex items-center gap-1 text-[11px] text-muted-foreground truncate max-w-[100px]"
                              title={t('leads.assignedLabel', {
                                name: item.assignedTo?.name || t('common.unassigned'),
                              })}
                            >
                              <UserIcon className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {item.assignedTo?.name || t('common.unassigned')}
                              </span>
                            </div>

                            {/* Direct Action Buttons */}
                            <div className="flex items-center gap-1">
                              {/* WhatsApp Button */}
                              {waCleanPhone ? (
                                <a
                                  href={`https://wa.me/${waCleanPhone}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={t('leads.chatOnWhatsapp')}
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center justify-center h-6 w-6 rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100 hover:text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-800 transition-colors"
                                >
                                  <MessageSquare className="w-3 h-3" />
                                </a>
                              ) : null}

                              {/* Direct Phone Call Button */}
                              {customerPhone ? (
                                <a
                                  href={`tel:${customerPhone}`}
                                  title={t('inquiries.callClient')}
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center justify-center h-6 w-6 rounded-md bg-blue-50 text-blue-600 hover:bg-blue-100 hover:text-blue-700 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-400 dark:border-blue-800 transition-colors"
                                >
                                  <Phone className="w-3 h-3" />
                                </a>
                              ) : null}

                              {/* Create Quotation Button */}
                              <a
                                href={`/quotations/create/${item.id}`}
                                title={t('leads.createQuotation')}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center justify-center h-6 w-6 rounded-md bg-purple-50 text-purple-600 hover:bg-purple-100 hover:text-purple-700 border border-purple-200 dark:bg-purple-950/50 dark:text-purple-400 dark:border-purple-800 transition-colors"
                              >
                                <FileText className="w-3 h-3" />
                              </a>

                              {/* Confirm Booking / Booked */}
                              {item.status === 'WON' ? (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300">
                                  <CheckCircle2 className="w-2.5 h-2.5 mr-0.5" />
                                  {t('leads.bookedBadge')}
                                </span>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleConfirmBooking(item.id);
                                  }}
                                  className="h-6 px-1.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 hover:text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                  title={t('leads.confirmBookingTooltip')}
                                >
                                  {t('leads.confirmBtn')}
                                </Button>
                              )}

                              {/* Transfer to Franchisee Studio (if Franchisor) */}
                              {franchisees && franchisees.length > 0 && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6 text-muted-foreground hover:text-primary"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setTransferLead({
                                      id: item.id,
                                      leadCode: item.leadCode,
                                      customerName:
                                        [item.customer?.firstName, item.customer?.lastName]
                                          .filter(Boolean)
                                          .join(' ') ||
                                        item.customer?.name ||
                                        item.customerName,
                                      phone: item.customer?.phone || item.customerPhone,
                                      eventType: item.eventType,
                                    });
                                  }}
                                  title={t('leads.transferLeadTooltip')}
                                >
                                  <Share2 className="w-3 h-3" />
                                </Button>
                              )}

                              {/* Edit Modal */}
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-muted-foreground hover:text-blue-600"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenDialog(item);
                                }}
                                title={t('leads.editLead')}
                              >
                                <Edit className="w-3 h-3" />
                              </Button>

                              {/* Delete Lead */}
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-muted-foreground hover:text-rose-600"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(item.id);
                                }}
                                title={t('leads.deleteLead')}
                              >
                                <Trash2 className="w-3 h-3" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* DATA TABLE / LIST VIEW */}
      {viewMode === 'list' && (
        <div className="border rounded-xl bg-card overflow-hidden shadow-xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('leads.colLeadCode')}</TableHead>
                <TableHead>{t('leads.colCustomer')}</TableHead>
                <TableHead>{t('leads.colStage')}</TableHead>
                <TableHead>{t('leads.colPackage')}</TableHead>
                <TableHead>{t('leads.colSource')}</TableHead>
                <TableHead>{t('leads.colExecutive')}</TableHead>
                <TableHead>{t('leads.colRevenue')}</TableHead>
                <TableHead>{t('leads.colFollowUps')}</TableHead>
                <TableHead className="w-[180px] text-right">{t('common.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredData.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    {t('leads.emptyList')}
                  </TableCell>
                </TableRow>
              ) : (
                filteredData.map((item) => {
                  const customerName =
                    [item.customer?.firstName, item.customer?.lastName]
                      .filter(Boolean)
                      .join(' ')
                      .trim() ||
                    item.customer?.name ||
                    item.customerName ||
                    t('inquiries.unknownClient');
                  const customerContact =
                    item.customer?.phone ||
                    item.customerPhone ||
                    item.customer?.email ||
                    t('leads.noContactInfo');
                  const waCleanPhone = cleanPhoneNumber(item.customer?.phone || item.customerPhone);

                  const stageInfo = KANBAN_STAGES.find((s) => s.key === item.status);

                  return (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        <a
                          href={`/leads/${item.id}`}
                          className="text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          {item.leadCode}
                        </a>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">{customerName}</div>
                        <div className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                          <span>{customerContact}</span>
                          {waCleanPhone && (
                            <a
                              href={`https://wa.me/${waCleanPhone}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={t('leads.chatOnWhatsapp')}
                              className="text-emerald-600 hover:text-emerald-700"
                            >
                              <MessageSquare className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            stageInfo?.badgeBg || 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {stageInfo ? t(stageInfo.labelKey) : item.status}
                        </span>
                      </TableCell>
                      <TableCell>{item.package?.name || 'N/A'}</TableCell>
                      <TableCell>{item.inquiry?.leadSource?.name || 'N/A'}</TableCell>
                      <TableCell>{item.assignedTo?.name || t('common.unassigned')}</TableCell>
                      <TableCell>
                        <div className="font-semibold text-foreground">
                          {formatINR(item.expectedRevenue)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {t('leads.probBadge', { pct: item.probability || 50 })}
                        </div>
                      </TableCell>
                      <TableCell>
                        {item.followUps && item.followUps.length > 0 ? (
                          <div className="text-xs">
                            <div className="font-medium text-foreground">
                              {format(new Date(item.followUps[0].followUpDate), 'dd MMM yyyy')}
                            </div>
                            <div className="text-muted-foreground">
                              {formatFollowUpStatusLabel(item.followUps[0].status)}
                            </div>
                          </div>
                        ) : item.expectedBookingDate ? (
                          <div className="text-xs text-muted-foreground">
                            {t('leads.eventLabel', {
                              date: format(new Date(item.expectedBookingDate), 'dd MMM yyyy'),
                            })}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground/60">{t('common.none')}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {item.status === 'WON' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3 mr-1" />
                              {t('leads.bookedBadge')}
                            </span>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleConfirmBooking(item.id)}
                              className="h-7 text-xs font-semibold bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 hover:text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              title={t('leads.confirmBookingTooltip')}
                            >
                              {t('leads.confirmBookingBtn')}
                            </Button>
                          )}
                          <a href={`/quotations/create/${item.id}`} title={t('leads.createQuotation')}>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-purple-600 hover:text-purple-700 hover:bg-purple-50 dark:text-purple-400 dark:hover:bg-purple-950"
                            >
                              <FileText className="w-4 h-4" />
                            </Button>
                          </a>
                          {franchisees && franchisees.length > 0 && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setTransferLead({
                                  id: item.id,
                                  leadCode: item.leadCode,
                                  customerName:
                                    [item.customer?.firstName, item.customer?.lastName]
                                      .filter(Boolean)
                                      .join(' ') ||
                                    item.customer?.name ||
                                    item.customerName,
                                  phone: item.customer?.phone || item.customerPhone,
                                  eventType: item.eventType,
                                });
                              }}
                              title={t('leads.transferLeadTooltip')}
                            >
                              <Share2 className="w-4 h-4 text-primary" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenDialog(item)}
                            title={t('leads.editLead')}
                          >
                            <Edit className="w-4 h-4 text-blue-500" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(item.id)}
                            title={t('leads.deleteLead')}
                          >
                            <Trash2 className="w-4 h-4 text-red-500" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* EDIT LEAD DIALOG */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('leads.editLead')}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('leads.statusStageLabel')}</Label>
                <Select
                  value={formData.status}
                  onValueChange={(v) => setFormData({ ...formData, status: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NEW">{t('leads.stages.newShort')}</SelectItem>
                    <SelectItem value="QUALIFIED">{t('leads.stages.qualified')}</SelectItem>
                    <SelectItem value="QUOTATION_SENT">{t('leads.stages.quotationSent')}</SelectItem>
                    <SelectItem value="NEGOTIATION">{t('leads.stages.negotiation')}</SelectItem>
                    <SelectItem value="WON">{t('leads.stages.wonShort')}</SelectItem>
                    <SelectItem value="LOST">{t('leads.stages.lost')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t('leads.probabilityPct')}</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={formData.probability || ''}
                  onChange={(e) => setFormData({ ...formData, probability: e.target.value })}
                />
              </div>
            </div>

            {formData.status === 'LOST' && (
              <div className="space-y-2">
                <Label>{t('leads.lostReason')}</Label>
                <Input
                  value={formData.lostReason || ''}
                  onChange={(e) => setFormData({ ...formData, lostReason: e.target.value })}
                  placeholder={t('leads.lostReasonPlaceholder')}
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('leads.expectedRevenueRupee')}</Label>
                <Input
                  type="number"
                  value={formData.expectedRevenue || ''}
                  onChange={(e) => setFormData({ ...formData, expectedRevenue: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>{t('leads.bookingDate')}</Label>
                <Input
                  type="date"
                  value={formData.expectedBookingDate || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, expectedBookingDate: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>{t('leads.packageLabel')}</Label>
              <Select
                value={formData.packageId || 'none'}
                onValueChange={(v) => setFormData({ ...formData, packageId: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('leads.selectPackage')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('leads.noneOption')}</SelectItem>
                  {packages.map((pkg) => (
                    <SelectItem key={pkg.id} value={pkg.id}>
                      {pkg.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('inquiries.formAssignTo')}</Label>
              <Select
                value={formData.assignedToId || 'none'}
                onValueChange={(v) => setFormData({ ...formData, assignedToId: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('leads.assignExecutive')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('leads.unassignedOption')}</SelectItem>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('common.notes')}</Label>
              <Textarea
                value={formData.notes || ''}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={handleSave} disabled={loading}>
              {loading ? t('common.saving') : t('common.saveChanges')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* FRANCHISE LEAD TRANSFER MODAL */}
      <TransferLeadModal
        lead={transferLead}
        franchisees={franchisees || []}
        onClose={() => setTransferLead(null)}
      />
    </div>
  );
}

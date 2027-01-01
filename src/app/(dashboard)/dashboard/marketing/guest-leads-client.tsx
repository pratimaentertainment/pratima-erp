'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'react-qr-code';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  Search,
  Users,
  Sparkles,
  Calendar,
  MessageSquare,
  Copy,
  Check,
  QrCode,
  Download,
  Filter,
  Clock,
  ArrowUpDown,
  ImageIcon,
  Send,
  Eye,
  CheckCircle2,
  ExternalLink,
  AlertTriangle,
  Trash2,
  Loader2,
  Power,
  PauseCircle,
  IndianRupee,
  XCircle,
  KeyRound,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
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
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { WhatsAppButton } from '@/components/ui/whatsapp-button';
import { buildGuestLeadPromoMessage } from '@/utils/whatsapp.utils';
import {
  deleteGuestSelfieAction,
  purgeOldGuestSelfiesAction,
  toggleGuestPortalAction,
  type MarketingGuestLeadItem,
} from '@/actions/marketing.actions';
import {
  reviewManualUpiOrderAction,
  type TenantGuestPhotoOrderRow,
} from '@/actions/guest-payment.actions';
import {
  getOrResendGuestMatchLinkAction,
  rotateGuestMatchLinkAction,
} from '@/actions/face-search.actions';
import { useTranslation } from '@/providers/i18n-context';

interface GuestLeadsClientProps {
  initialLeads: MarketingGuestLeadItem[];
  studioName: string;
  tenantSlug?: string;
  universalQrCode?: string;
  isGuestPortalEnabled?: boolean;
  canTogglePortal?: boolean;
  canManagePaymentOrders?: boolean;
  initialOrders?: TenantGuestPhotoOrderRow[];
}

export function GuestLeadsClient({
  initialLeads,
  studioName,
  tenantSlug,
  universalQrCode,
  isGuestPortalEnabled = true,
  canTogglePortal = true,
  canManagePaymentOrders = false,
  initialOrders = [],
}: GuestLeadsClientProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [leads, setLeads] = React.useState<MarketingGuestLeadItem[]>(initialLeads);
  const [orders, setOrders] = React.useState<TenantGuestPhotoOrderRow[]>(initialOrders);
  const [orderStatusFilter, setOrderStatusFilter] = React.useState<string>('ALL');
  const [reviewingOrderId, setReviewingOrderId] = React.useState<string | null>(null);
  const [rejectingOrder, setRejectingOrder] = React.useState<TenantGuestPhotoOrderRow | null>(null);
  const [rejectionReason, setRejectionReason] = React.useState<string>('');
  const [approvedTokenModal, setApprovedTokenModal] = React.useState<{
    orderNumber: string;
    guestName: string;
    itemCount: number;
    downloadToken: string;
    accessExpiresAt?: string;
  } | null>(null);
  const [copiedToken, setCopiedToken] = React.useState<boolean>(false);
  const [rotatingLeadId, setRotatingLeadId] = React.useState<string | null>(null);
  const [confirmResetLead, setConfirmResetLead] = React.useState<MarketingGuestLeadItem | null>(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'ALL' | 'MATCHED' | 'PENDING'>('ALL');
  const [eventFilter, setEventFilter] = React.useState<string>('ALL');
  const [sortBy, setSortBy] = React.useState<'NEWEST' | 'OLDEST' | 'NAME_ASC'>('NEWEST');
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  // Lightbox selfie preview state
  const [previewLead, setPreviewLead] = React.useState<MarketingGuestLeadItem | null>(null);

  // Custom promotional message dialog state
  const [promoLead, setPromoLead] = React.useState<MarketingGuestLeadItem | null>(null);
  const [customDiscount, setCustomDiscount] = React.useState<number>(10);
  const [customMessage, setCustomMessage] = React.useState<string>('');
  const [showQrModal, setShowQrModal] = React.useState<boolean>(false);
  const [portalEnabledState, setPortalEnabledState] = React.useState<boolean | null>(null);
  const [isTogglingPortal, setIsTogglingPortal] = React.useState<boolean>(false);
  const portalEnabled = portalEnabledState ?? isGuestPortalEnabled;
  const [isPurgingSelfies, setIsPurgingSelfies] = React.useState<boolean>(false);
  const [deletingSelfieId, setDeletingSelfieId] = React.useState<string | null>(null);
  const qrWrapperRef = React.useRef<HTMLDivElement | null>(null);

  // Extract distinct event titles / eventTagLabels for filter dropdown
  const uniqueEvents = React.useMemo(() => {
    const map = new Map<string, string>();
    leads.forEach((l) => {
      if (l.booking?.id && (l.eventTagLabel || l.booking?.title)) {
        map.set(l.booking.id, l.eventTagLabel || l.booking.title);
      }
    });
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [leads]);

  // Executive KPI summary calculations
  const kpis = React.useMemo(() => {
    const total = leads.length;
    const matched = leads.filter((l) => l.isMatched).length;
    const pending = total - matched;
    const eventsCovered = new Set(leads.map((l) => l.bookingId).filter(Boolean)).size;
    const totalPhotosDelivered = leads.reduce((acc, curr) => acc + (curr.matchedPhotosCount || 0), 0);
    return { total, matched, pending, eventsCovered, totalPhotosDelivered };
  }, [leads]);

  // Filtered and sorted leads list
  const filteredLeads = React.useMemo(() => {
    let result = [...leads];

    // Search query across name, phone, and event title
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (l) =>
          l.guestName.toLowerCase().includes(q) ||
          l.whatsappNumber.includes(q) ||
          (l.eventTagLabel && l.eventTagLabel.toLowerCase().includes(q)) ||
          (l.booking?.title && l.booking.title.toLowerCase().includes(q)) ||
          (l.booking?.bookingNumber && l.booking.bookingNumber.toLowerCase().includes(q))
      );
    }

    // Match status filter
    if (statusFilter === 'MATCHED') {
      result = result.filter((l) => l.isMatched);
    } else if (statusFilter === 'PENDING') {
      result = result.filter((l) => !l.isMatched);
    }

    // Event filter
    if (eventFilter !== 'ALL') {
      result = result.filter((l) => l.bookingId === eventFilter);
    }

    // Sort order
    result.sort((a, b) => {
      if (sortBy === 'NEWEST') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === 'OLDEST') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortBy === 'NAME_ASC') {
        return a.guestName.localeCompare(b.guestName);
      }
      return 0;
    });

    return result;
  }, [leads, searchQuery, statusFilter, eventFilter, sortBy]);

  const handleTogglePortal = async () => {
    const nextEnabled = !portalEnabled;
    setIsTogglingPortal(true);
    try {
      const res = await toggleGuestPortalAction(nextEnabled);
      if (res.success && res.data) {
        setPortalEnabledState(res.data.enabled);
        toast.success(
          res.data.enabled ? t('marketing.toastPortalEnabled') : t('marketing.toastPortalPaused')
        );
        router.refresh();
      } else {
        toast.error((!res.success && res.error) || 'Failed to update Guest Portal status.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update Guest Portal status.');
    } finally {
      setIsTogglingPortal(false);
    }
  };

  const handleCopyPhone = (leadId: string, phone: string) => {
    navigator.clipboard.writeText(phone);
    setCopiedId(leadId);
    toast.success(t('marketing.toastPhoneCopied', { phone }));
    setTimeout(() => {
      setCopiedId(null);
    }, 2000);
  };

  const handleOpenPromoModal = (lead: MarketingGuestLeadItem) => {
    setPromoLead(lead);
    setCustomDiscount(10);
    setCustomMessage(
      buildGuestLeadPromoMessage({
        guestName: lead.guestName,
        studioName,
        discountPercentage: 10,
      })
    );
  };

  const handleDiscountChange = (newDiscount: number) => {
    setCustomDiscount(newDiscount);
    if (promoLead) {
      setCustomMessage(
        buildGuestLeadPromoMessage({
          guestName: promoLead.guestName,
          studioName,
          discountPercentage: newDiscount,
        })
      );
    }
  };

  const universalQrUrl = React.useMemo(() => {
    if (typeof window === 'undefined') return '';
    const identifier = universalQrCode || tenantSlug || '';
    return `${window.location.origin}/guest/${identifier}`;
  }, [tenantSlug, universalQrCode]);

  const handleCopyQrLink = () => {
    if (!universalQrUrl) return;
    navigator.clipboard.writeText(universalQrUrl);
    toast.success(t('marketing.toastQrLinkCopied'));
  };

  const handleDownloadQrSvg = () => {
    const svgEl = qrWrapperRef.current?.querySelector('svg');
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const svgSource = serializer.serializeToString(svgEl);
    const blob = new Blob([svgSource], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(tenantSlug || 'studio').replace(/[^a-z0-9-_]/gi, '-')}-guest-portal-qr.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDeleteGuestSelfie = async (leadId: string) => {
    if (typeof window !== 'undefined' && !window.confirm(t('marketing.confirmDeleteSelfie'))) {
      return;
    }
    setDeletingSelfieId(leadId);
    try {
      const res = await deleteGuestSelfieAction(leadId);
      if (res.success) {
        setLeads((prev) =>
          prev.map((item) => (item.id === leadId ? { ...item, selfieImageUrl: null } : item))
        );
        setPreviewLead((prev) => (prev && prev.id === leadId ? { ...prev, selfieImageUrl: null } : prev));
        toast.success(t('marketing.toastSelfieDeleted'));
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to delete guest photo.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete guest photo.');
    } finally {
      setDeletingSelfieId(null);
    }
  };

  const handlePurgeOldSelfies = async () => {
    if (typeof window !== 'undefined' && !window.confirm(t('marketing.confirmPurgeSelfies'))) {
      return;
    }
    setIsPurgingSelfies(true);
    try {
      const res = await purgeOldGuestSelfiesAction(30);
      if (res.success && res.data) {
        const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
        setLeads((prev) =>
          prev.map((item) =>
            new Date(item.createdAt).getTime() < cutoffMs ? { ...item, selfieImageUrl: null } : item
          )
        );
        toast.success(t('marketing.toastSelfiesPurged', { count: res.data.purgedCount }));
        router.refresh();
      } else {
        toast.error((!res.success && res.error) || 'Failed to purge old guest selfies.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to purge old guest selfies.');
    } finally {
      setIsPurgingSelfies(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground font-heading">
              {t('marketing.pageTitle')}
            </h1>
            <Badge variant="outline" className="text-primary border-primary/30 text-xs">
              {t('marketing.phaseBadge')}
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            {t('marketing.pageDesc')}
          </p>
        </div>

        {universalQrUrl && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowQrModal(true)}
              className="gap-1.5 shrink-0"
              title={t('marketing.viewQrBtn')}
            >
              <QrCode className="h-4 w-4 text-primary" />
              <span>{t('marketing.viewQrBtn')}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyQrLink}
              className="gap-1.5 shrink-0"
              title={t('marketing.copyGuestQrBtn')}
            >
              <Copy className="h-4 w-4 text-primary" />
              <span>{t('marketing.copyGuestQrBtn')}</span>
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={() => window.open(universalQrUrl, '_blank', 'noopener,noreferrer')}
              className="gap-1.5 shrink-0"
            >
              <ExternalLink className="h-4 w-4" />
              <span>{t('marketing.openPublicPortalBtn')}</span>
            </Button>
            {canTogglePortal && leads.some((l) => Boolean(l.selfieImageUrl)) && (
              <Button
                variant="outline"
                size="sm"
                disabled={isPurgingSelfies}
                onClick={handlePurgeOldSelfies}
                className="gap-1.5 shrink-0 text-rose-600 hover:text-rose-700 border-rose-500/30 hover:bg-rose-500/10"
                title={t('marketing.purgeSelfiesBtn')}
              >
                {isPurgingSelfies ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>{t('marketing.purgeSelfiesBtn')}</span>
              </Button>
            )}
          </div>
        )}
      </div>

      <div
        className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
          portalEnabled
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
            : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
        }`}
      >
        <div className="flex items-start sm:items-center gap-2.5">
          {portalEnabled ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0 text-amber-600 dark:text-amber-400" />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={
                portalEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold'
              }
            >
              {portalEnabled ? t('marketing.portalStatusActive') : t('marketing.portalStatusPaused')}
            </Badge>
            {!portalEnabled && <span>{t('marketing.portalPausedNotice')}</span>}
          </div>
        </div>
        {canTogglePortal && (
          <Button
            type="button"
            size="sm"
            variant={portalEnabled ? 'outline' : 'default'}
            disabled={isTogglingPortal}
            onClick={handleTogglePortal}
            className={
              portalEnabled
                ? 'h-8 text-xs gap-1.5 shrink-0 border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/15'
                : 'h-8 text-xs gap-1.5 shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white'
            }
          >
            {isTogglingPortal ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : portalEnabled ? (
              <PauseCircle className="h-3.5 w-3.5" />
            ) : (
              <Power className="h-3.5 w-3.5" />
            )}
            <span>
              {portalEnabled ? t('marketing.pausePortalBtn') : t('marketing.enablePortalBtn')}
            </span>
          </Button>
        )}
      </div>

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/60 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t('marketing.kpiTotalLeads')}
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Users className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-heading">{kpis.total}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {kpis.eventsCovered === 1
                ? t('marketing.kpiAcrossEventsSingle')
                : t('marketing.kpiAcrossEventsPlural', { count: kpis.eventsCovered })}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t('marketing.kpiAiMatched')}
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Sparkles className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-heading text-emerald-600 dark:text-emerald-400">
              {kpis.matched}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {t('marketing.kpiRecognitionRate', {
                rate: kpis.total > 0 ? Math.round((kpis.matched / kpis.total) * 100) : 0,
              })}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t('marketing.kpiPendingMatching')}
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Clock className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-heading text-amber-600 dark:text-amber-400">
              {kpis.pending}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {t('marketing.kpiPendingSub')}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t('marketing.kpiWhatsappReachable')}
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <MessageSquare className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-heading">
              {leads.filter((l) => l.whatsappNumber).length}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {t('marketing.kpiWhatsappSub')}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between bg-card p-4 rounded-xl border border-border/60 shadow-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={t('marketing.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter */}
          <Select
            value={statusFilter}
            onValueChange={(val) => setStatusFilter((val as 'ALL' | 'MATCHED' | 'PENDING') || 'ALL')}
          >
            <SelectTrigger className="w-[140px] h-9 text-xs">
              <SelectValue placeholder={t('marketing.allStatusOpt')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{t('marketing.allStatusOpt')}</SelectItem>
              <SelectItem value="MATCHED">{t('marketing.matchedOpt')}</SelectItem>
              <SelectItem value="PENDING">{t('marketing.pendingOpt')}</SelectItem>
            </SelectContent>
          </Select>

          {/* Event Filter */}
          {uniqueEvents.length > 0 && (
            <Select value={eventFilter} onValueChange={(val) => setEventFilter(val || 'ALL')}>
              <SelectTrigger className="w-[160px] h-9 text-xs truncate">
                <SelectValue placeholder={t('marketing.allEventsOpt')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('marketing.allEventsOpt')}</SelectItem>
                {uniqueEvents.map((evt) => (
                  <SelectItem key={evt.id} value={evt.id} className="text-xs truncate">
                    {evt.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Sort Filter */}
          <Select
            value={sortBy}
            onValueChange={(val) => setSortBy((val as 'NEWEST' | 'OLDEST' | 'NAME_ASC') || 'NEWEST')}
          >
            <SelectTrigger className="w-[130px] h-9 text-xs">
              <SelectValue placeholder={t('marketing.sortNewest')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NEWEST">{t('marketing.sortNewest')}</SelectItem>
              <SelectItem value="OLDEST">{t('marketing.sortOldest')}</SelectItem>
              <SelectItem value="NAME_ASC">{t('marketing.sortNameAsc')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Main Guest Leads Table */}
      <Card className="border-border/60 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="w-[260px] font-semibold text-foreground">
                  {t('marketing.colGuest')}
                </TableHead>
                <TableHead className="w-[190px] font-semibold text-foreground">
                  {t('marketing.colWhatsappNumber')}
                </TableHead>
                <TableHead className="w-[240px] font-semibold text-foreground">
                  {t('marketing.colSourceEvent')}
                </TableHead>
                <TableHead className="w-[180px] font-semibold text-foreground">
                  {t('marketing.colMatchStatus')}
                </TableHead>
                <TableHead className="w-[220px] text-right font-semibold text-foreground pr-6">
                  {t('common.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLeads.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-64 text-center">
                    <div className="flex flex-col items-center justify-center space-y-3">
                      <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
                        <Users className="h-6 w-6" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-base font-medium text-foreground">
                          {t('marketing.emptyTitle')}
                        </p>
                        <p className="text-sm text-muted-foreground max-w-sm">
                          {searchQuery || statusFilter !== 'ALL' || eventFilter !== 'ALL'
                            ? t('marketing.emptyFilteredDesc')
                            : t('marketing.emptyStandeeDesc')}
                        </p>
                      </div>
                      {universalQrUrl && !searchQuery && (
                        <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => setShowQrModal(true)}
                            className="gap-1.5"
                          >
                            <QrCode className="h-4 w-4" />
                            <span>{t('marketing.viewQrBtn')}</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleCopyQrLink}
                            className="gap-1.5"
                          >
                            <Copy className="h-4 w-4" />
                            <span>{t('marketing.copyStandeeQrBtn')}</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredLeads.map((lead) => {
                  const defaultPromoText = buildGuestLeadPromoMessage({
                    guestName: lead.guestName,
                    studioName,
                    discountPercentage: 10,
                  });

                  return (
                    <TableRow key={lead.id} className="hover:bg-muted/30 transition-colors">
                      {/* Guest Details */}
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {lead.selfieImageUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewLead(lead)}
                              className="relative group rounded-full ring-2 ring-primary/20 hover:ring-primary/60 transition-all focus:outline-none focus:ring-2 focus:ring-primary"
                              title="Click to view full selfie"
                            >
                              <Avatar size="default" className="h-10 w-10">
                                <AvatarImage
                                  src={lead.selfieImageUrl}
                                  alt={lead.guestName}
                                  className="object-cover"
                                />
                                <AvatarFallback className="bg-primary/10 text-primary font-semibold text-xs">
                                  {lead.guestName
                                    .split(' ')
                                    .map((n) => n[0])
                                    .join('')
                                    .slice(0, 2)
                                    .toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                <Eye className="h-3.5 w-3.5 text-white" />
                              </div>
                            </button>
                          ) : (
                            <div
                              className="h-10 w-10 rounded-full bg-muted border border-border/60 flex items-center justify-center text-muted-foreground shrink-0"
                              title={t('marketing.noSelfieBadge')}
                            >
                              <ImageIcon className="h-4 w-4 opacity-60" />
                            </div>
                          )}

                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-semibold text-foreground leading-tight">
                                {lead.guestName}
                              </p>
                              {!lead.selfieImageUrl && (
                                <Badge
                                  variant="secondary"
                                  className="text-[10px] px-1.5 py-0 font-normal text-muted-foreground"
                                >
                                  {t('marketing.noSelfieBadge')}
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              <span>{format(new Date(lead.createdAt), 'dd MMM yyyy, hh:mm a')}</span>
                            </div>
                          </div>
                        </div>
                      </TableCell>

                      {/* WhatsApp Contact */}
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 rounded-md">
                            🇮🇳 +91
                          </span>
                          <span className="font-mono text-xs font-medium text-foreground">
                            {lead.whatsappNumber.startsWith('91')
                              ? lead.whatsappNumber.slice(2)
                              : lead.whatsappNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyPhone(lead.id, lead.whatsappNumber)}
                            className="text-muted-foreground hover:text-foreground transition-colors p-1"
                            title="Copy number"
                          >
                            {copiedId === lead.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </TableCell>

                      {/* Source Event & Opt-In Consent */}
                      <TableCell>
                        <div className="space-y-1">
                          {lead.eventTagLabel || lead.booking ? (
                            <div className="space-y-0.5">
                              <p
                                className="text-sm font-medium text-foreground truncate max-w-[230px]"
                                title={lead.eventTagLabel || lead.booking?.title || ''}
                              >
                                {lead.eventTagLabel || lead.booking?.title}
                              </p>
                              {lead.booking && (
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  <span className="font-mono text-[11px] text-muted-foreground/80">
                                    {lead.booking.bookingNumber}
                                  </span>
                                  <span>•</span>
                                  <span>
                                    {lead.booking.startDate
                                      ? format(new Date(lead.booking.startDate), 'dd MMM yyyy')
                                      : 'Active'}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center text-xs text-muted-foreground italic">
                              {t('marketing.walkInSource')}
                            </span>
                          )}

                          <div className="flex flex-wrap items-center gap-1">
                            {lead.marketingOptedOutAt ? (
                              <Badge variant="outline" className="text-[10px] text-rose-600 border-rose-500/30">
                                {t('marketing.optedOutBadge')}
                              </Badge>
                            ) : lead.marketingOptIn ? (
                              <Badge variant="outline" className="text-[10px] text-emerald-700 dark:text-emerald-300 border-emerald-500/30 bg-emerald-500/5">
                                {t('marketing.offersOptInBadge')}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                {t('marketing.eventAlertsOnlyBadge')}
                              </Badge>
                            )}
                            {lead.photoReadyNotifiedAt && (
                              <Badge variant="secondary" className="text-[10px]">
                                {t('marketing.photoLinkSentBadge')}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      {/* AI Face Match Status */}
                      <TableCell>
                        <div className="space-y-1">
                          {lead.isMatched ? (
                            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 gap-1 text-[11px] font-medium">
                              <Sparkles className="h-3 w-3" />
                              <span>{t('marketing.matchedPhotosBadge', { count: lead.matchedPhotosCount })}</span>
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="text-amber-600 dark:text-amber-400 border-amber-500/30 gap-1 text-[11px] font-normal"
                            >
                              <Clock className="h-3 w-3" />
                              <span>{t('marketing.pendingMatchingBadge')}</span>
                            </Badge>
                          )}
                          {(lead.paidOrdersCount ?? 0) > 0 && (
                            <div>
                              <Badge variant="secondary" className="text-[10px] gap-1">
                                <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600" />
                                <span>{t('marketing.paidOrdersCountBadge', { count: lead.paidOrdersCount })}</span>
                              </Badge>
                            </div>
                          )}
                        </div>
                      </TableCell>

                      {/* Actions Column with Non-Rotating Resend Link + Explicit Reset Link */}
                      <TableCell className="text-right pr-6">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={rotatingLeadId === lead.id}
                            onClick={async () => {
                              setRotatingLeadId(lead.id);
                              try {
                                const res = await getOrResendGuestMatchLinkAction(lead.id);
                                if (!res.success || !res.data) {
                                  toast.error(res.error || t('marketing.rotateMatchFailed'));
                                  return;
                                }
                                const cleanDigits = res.data.whatsappNumber.replace(/\D/g, '');
                                const msg = `Hi ${res.data.guestName}, your event photos from ${studioName} are ready! Open your personal link to upload a quick selfie & view/download your photos: ${res.data.matchUrl}`;
                                navigator.clipboard?.writeText(res.data.matchUrl).catch(() => {});
                                window.open(
                                  `https://wa.me/${cleanDigits}?text=${encodeURIComponent(msg)}`,
                                  '_blank',
                                  'noopener,noreferrer'
                                );
                                setLeads((prev) =>
                                  prev.map((row) =>
                                    row.id === lead.id
                                      ? { ...row, photoReadyNotifiedAt: res.data!.photoReadyNotifiedAt }
                                      : row
                                  )
                                );
                                toast.success(t('marketing.resendMatchSuccessToast'));
                              } finally {
                                setRotatingLeadId(null);
                              }
                            }}
                            className="h-8 px-2.5 text-xs gap-1.5"
                            title={t('marketing.resendMatchGalleryBtn')}
                          >
                            {rotatingLeadId === lead.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5 text-primary" />
                            )}
                            <span>{t('marketing.resendMatchGalleryBtn')}</span>
                          </Button>

                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={rotatingLeadId === lead.id}
                            onClick={() => setConfirmResetLead(lead)}
                            className="h-8 w-8 text-muted-foreground hover:text-amber-600"
                            title={t('marketing.resetMatchLinkTitle')}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>

                          <WhatsAppButton
                            phone={lead.whatsappNumber}
                            messageText={defaultPromoText}
                            label={t('marketing.sendPromoBtn')}
                            size="sm"
                            title={`${t('marketing.sendPromoBtn')} — ${lead.guestName}`}
                          />

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenPromoModal(lead)}
                            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                            title={t('marketing.promoModalTitle')}
                          >
                            {t('marketing.customizeBtn')}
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
      </Card>

      {/* Lightbox Selfie Modal */}
      {previewLead && (
        <Dialog open={Boolean(previewLead)} onOpenChange={(open) => !open && setPreviewLead(null)}>
          <DialogContent className="max-w-md p-6">
            <DialogHeader>
              <DialogTitle className="text-lg font-heading">
                {t('marketing.selfieModalTitle', { name: previewLead.guestName })}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('marketing.selfieModalDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 my-2">
              <div className="relative aspect-square w-full rounded-xl overflow-hidden border bg-muted shadow-inner flex items-center justify-center">
                {previewLead.selfieImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewLead.selfieImageUrl}
                    alt={previewLead.guestName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="text-center text-muted-foreground text-sm">
                    <ImageIcon className="h-10 w-10 mx-auto mb-2 opacity-50" />
                    {t('marketing.noImageAvail')}
                  </div>
                )}
              </div>

              <div className="bg-muted/40 rounded-lg p-3 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t('common.whatsapp')}:</span>
                  <span className="font-mono font-medium">+{previewLead.whatsappNumber}</span>
                </div>
                {previewLead.booking && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t('marketing.colSourceEvent')}:</span>
                    <span className="font-medium text-right">{previewLead.booking.title}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t('quotations.colStatus')}:</span>
                  <span className="font-medium">
                    {previewLead.isMatched
                      ? t('marketing.matchedPhotosBadge', { count: previewLead.matchedPhotosCount })
                      : t('marketing.pendingIndexingText')}
                  </span>
                </div>
              </div>
            </div>

            <DialogFooter className="flex sm:justify-between items-center gap-2">
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setPreviewLead(null)}>
                  {t('common.close')}
                </Button>
                {canTogglePortal && previewLead.selfieImageUrl && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={deletingSelfieId === previewLead.id}
                    onClick={() => handleDeleteGuestSelfie(previewLead.id)}
                    className="gap-1.5 text-rose-600 hover:text-rose-700 border-rose-500/30 hover:bg-rose-500/10"
                  >
                    {deletingSelfieId === previewLead.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>{t('marketing.deleteSelfieBtn')}</span>
                  </Button>
                )}
              </div>
              <WhatsAppButton
                phone={previewLead.whatsappNumber}
                messageText={buildGuestLeadPromoMessage({
                  guestName: previewLead.guestName,
                  studioName,
                  discountPercentage: 10,
                })}
                label={t('marketing.sendWhatsappBtn')}
                size="sm"
              />
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Customize Promo Message Dialog */}
      {promoLead && (
        <Dialog open={Boolean(promoLead)} onOpenChange={(open) => !open && setPromoLead(null)}>
          <DialogContent className="max-w-lg p-6">
            <DialogHeader>
              <DialogTitle className="text-lg font-heading">
                {t('marketing.promoModalTitle')}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('marketing.promoModalDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 my-2">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  {t('marketing.discountPctLabel')}
                </label>
                <div className="flex items-center gap-2 mt-1.5">
                  {[10, 15, 20, 25].map((discount) => (
                    <Button
                      key={discount}
                      type="button"
                      variant={customDiscount === discount ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => handleDiscountChange(discount)}
                      className="h-8 text-xs font-semibold"
                    >
                      {t('marketing.discountOffPill', { pct: discount })}
                    </Button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  {t('marketing.messagePreviewLabel')}
                </label>
                <textarea
                  rows={4}
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  className="w-full mt-1.5 p-3 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary font-sans leading-relaxed resize-none"
                />
              </div>

              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {t('marketing.zeroCostBanner')}
                </span>
              </div>
            </div>

            <DialogFooter className="flex sm:justify-between items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setPromoLead(null)}>
                {t('common.cancel')}
              </Button>
              <WhatsAppButton
                phone={promoLead.whatsappNumber}
                messageText={customMessage}
                label={t('marketing.launchWhatsappBtn')}
                size="sm"
                onClick={() => setPromoLead(null)}
              />
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Universal Studio Guest QR Standee Dialog */}
      {universalQrUrl && (
        <Dialog open={showQrModal} onOpenChange={setShowQrModal}>
          <DialogContent className="max-w-md p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-lg font-heading">
                <QrCode className="h-5 w-5 text-primary" />
                <span>{t('marketing.qrModalTitle')}</span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('marketing.qrModalDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col items-center gap-4 my-2">
              <div className="bg-white p-5 rounded-2xl border shadow-xs flex flex-col items-center gap-2">
                <div ref={qrWrapperRef}>
                  <QRCode value={universalQrUrl} size={208} level="M" />
                </div>
                <span className="text-[11px] font-bold tracking-wide text-slate-800 uppercase">
                  {studioName}
                </span>
              </div>

              <div className="w-full rounded-lg border bg-muted/40 px-3 py-2 text-[11px] font-mono text-muted-foreground break-all text-center">
                {universalQrUrl}
              </div>

              {!portalEnabled && (
                <div className="w-full rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                  <span>{t('marketing.portalPausedNotice')}</span>
                  {canTogglePortal && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isTogglingPortal}
                      onClick={handleTogglePortal}
                      className="h-7 text-[11px] px-2.5 shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      {t('marketing.enablePortalBtn')}
                    </Button>
                  )}
                </div>
              )}
            </div>

            <DialogFooter className="flex flex-wrap sm:justify-between items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleCopyQrLink} className="gap-1.5">
                <Copy className="h-3.5 w-3.5" />
                <span>{t('marketing.copyGuestQrBtn')}</span>
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="default" size="sm" onClick={handleDownloadQrSvg} className="gap-1.5">
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('marketing.downloadQrSvgBtn')}</span>
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Guest Photo Orders & Manual UPI Verification (Strict Admin/Finance RBAC) */}
      {canManagePaymentOrders && (
        <Card className="border-border/60 shadow-2xs">
          <CardHeader className="pb-4 border-b bg-muted/20">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <IndianRupee className="h-4 w-4 text-primary" />
                  <span>{t('marketing.guestOrdersTitle')}</span>
                </CardTitle>
                <CardDescription className="text-xs mt-1">
                  {t('marketing.guestOrdersDesc')}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={orderStatusFilter}
                  onValueChange={(val) => setOrderStatusFilter(val || 'ALL')}
                >
                  <SelectTrigger className="w-[190px] h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">{t('marketing.orderFilterAll')}</SelectItem>
                    <SelectItem value="AWAITING_VERIFICATION">{t('marketing.orderFilterAwaiting')}</SelectItem>
                    <SelectItem value="PAID">{t('marketing.orderFilterPaid')}</SelectItem>
                    <SelectItem value="PENDING">{t('marketing.orderFilterPending')}</SelectItem>
                    <SelectItem value="REJECTED">{t('marketing.orderFilterRejected')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {(() => {
              const filteredOrders =
                orderStatusFilter === 'ALL'
                  ? orders
                  : orders.filter((o) => o.status === orderStatusFilter);

              if (filteredOrders.length === 0) {
                return (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    {t('marketing.guestOrdersEmpty')}
                  </div>
                );
              }

              return (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">{t('marketing.orderColNumber')}</TableHead>
                        <TableHead className="text-xs">{t('marketing.colGuest')}</TableHead>
                        <TableHead className="text-xs">{t('marketing.orderColPhotos')}</TableHead>
                        <TableHead className="text-xs">{t('marketing.orderColAmount')}</TableHead>
                        <TableHead className="text-xs">{t('marketing.orderColPaymentRef')}</TableHead>
                        <TableHead className="text-xs">{t('marketing.orderColStatus')}</TableHead>
                        <TableHead className="text-xs text-right">{t('common.actions')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredOrders.map((order) => (
                        <TableRow key={order.id}>
                          <TableCell className="text-xs font-mono font-semibold">
                            {order.orderNumber}
                            <div className="text-[10px] font-sans font-normal text-muted-foreground">
                              {format(new Date(order.createdAt), 'MMM d, yyyy HH:mm')}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium">{order.guestName}</div>
                            <div className="text-[11px] text-muted-foreground">+{order.buyerPhone}</div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge variant="secondary" className="text-[11px]">
                              {t('marketing.orderPhotosCount', { count: order.itemCount })}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs font-semibold tabular-nums">
                            ₹{(order.amountPaise / 100).toLocaleString('en-IN')}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium">{order.paymentMethod}</div>
                            {order.upiUtrNumber && (
                              <div className="text-[11px] font-mono text-muted-foreground">
                                UTR: {order.upiUtrNumber}
                              </div>
                            )}
                            {order.razorpayPaymentId && (
                              <div className="text-[11px] font-mono text-muted-foreground">
                                {order.razorpayPaymentId}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge
                              variant={
                                order.status === 'PAID'
                                  ? 'default'
                                  : order.status === 'AWAITING_VERIFICATION'
                                  ? 'secondary'
                                  : 'outline'
                              }
                              className="text-[11px]"
                            >
                              {order.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-right">
                            {order.paymentMethod === 'MANUAL_UPI' &&
                            order.status === 'AWAITING_VERIFICATION' ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="default"
                                  disabled={reviewingOrderId === order.id}
                                  className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                  onClick={async () => {
                                    setReviewingOrderId(order.id);
                                    try {
                                      const res = await reviewManualUpiOrderAction({
                                        orderId: order.id,
                                        decision: 'APPROVE',
                                      });
                                      if (!res.success || !res.data) {
                                        toast.error(res.error || t('marketing.orderApproveFailed'));
                                        return;
                                      }
                                      setOrders((prev) =>
                                        prev.map((row) =>
                                          row.id === order.id
                                            ? {
                                                ...row,
                                                status: 'PAID',
                                                verifiedAt: new Date().toISOString(),
                                                accessExpiresAt: res.data?.accessExpiresAt || null,
                                              }
                                            : row
                                        )
                                      );
                                      if (res.data.downloadToken) {
                                        setApprovedTokenModal({
                                          orderNumber: res.data.orderNumber,
                                          guestName: order.guestName,
                                          itemCount: order.itemCount,
                                          downloadToken: res.data.downloadToken,
                                          accessExpiresAt: res.data.accessExpiresAt,
                                        });
                                      }
                                      toast.success(t('marketing.orderApprovedToast'));
                                      router.refresh();
                                    } finally {
                                      setReviewingOrderId(null);
                                    }
                                  }}
                                >
                                  {reviewingOrderId === order.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    t('marketing.approveUpiBtn')
                                  )}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={reviewingOrderId === order.id}
                                  className="h-7 px-2.5 text-[11px] text-destructive"
                                  onClick={() => {
                                    setRejectingOrder(order);
                                    setRejectionReason('');
                                  }}
                                >
                                  {t('marketing.rejectUpiBtn')}
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">
                                {order.status === 'PAID'
                                  ? `${order.downloadCount}/${order.maxDownloads}`
                                  : order.rejectionReason || '—'}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* Reject Manual UPI Dialog */}
      {rejectingOrder && (
        <Dialog open={Boolean(rejectingOrder)} onOpenChange={(open) => !open && setRejectingOrder(null)}>
          <DialogContent className="max-w-md p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <XCircle className="h-4 w-4 text-destructive" />
                <span>{t('marketing.rejectModalTitle', { orderNumber: rejectingOrder.orderNumber })}</span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('marketing.rejectModalDesc')}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <Input
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder={t('marketing.rejectReasonPlaceholder')}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setRejectingOrder(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={reviewingOrderId === rejectingOrder.id}
                onClick={async () => {
                  const reason = rejectionReason.trim();
                  if (!reason) {
                    toast.error(t('marketing.rejectReasonRequired'));
                    return;
                  }
                  setReviewingOrderId(rejectingOrder.id);
                  try {
                    const res = await reviewManualUpiOrderAction({
                      orderId: rejectingOrder.id,
                      decision: 'REJECT',
                      rejectionReason: reason,
                    });
                    if (!res.success) {
                      toast.error(res.error || t('marketing.orderRejectFailed'));
                      return;
                    }
                    setOrders((prev) =>
                      prev.map((row) =>
                        row.id === rejectingOrder.id
                          ? { ...row, status: 'REJECTED', rejectionReason: reason }
                          : row
                      )
                    );
                    setRejectingOrder(null);
                    toast.success(t('marketing.orderRejectedToast'));
                    router.refresh();
                  } finally {
                    setReviewingOrderId(null);
                  }
                }}
              >
                {t('marketing.confirmRejectBtn')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* One-Time Scoped Unlock Token Dialog after Manual UPI Approval */}
      {approvedTokenModal && (
        <Dialog
          open={Boolean(approvedTokenModal)}
          onOpenChange={(open) => !open && setApprovedTokenModal(null)}
        >
          <DialogContent className="max-w-md p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <KeyRound className="h-4 w-4 text-emerald-600" />
                <span>{t('marketing.unlockTokenModalTitle')}</span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('marketing.unlockTokenModalDesc', {
                  guest: approvedTokenModal.guestName,
                  count: approvedTokenModal.itemCount,
                })}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="p-3 rounded-lg border bg-muted/40 font-mono text-xs break-all">
                {approvedTokenModal.downloadToken}
              </div>
              <div className="p-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{t('marketing.unlockTokenScopeNote')}</span>
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(approvedTokenModal.downloadToken);
                  setCopiedToken(true);
                  toast.success(t('marketing.unlockTokenCopied'));
                  setTimeout(() => setCopiedToken(false), 2000);
                }}
                className="gap-1.5"
              >
                {copiedToken ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{t('marketing.copyUnlockTokenBtn')}</span>
              </Button>
              <Button size="sm" onClick={() => setApprovedTokenModal(null)}>
                {t('common.close')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Explicit Reset Match Link Confirm Dialog (Revokes Old Link) */}
      {confirmResetLead && (
        <Dialog
          open={Boolean(confirmResetLead)}
          onOpenChange={(open) => !open && setConfirmResetLead(null)}
        >
          <DialogContent className="max-w-md p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <RotateCcw className="h-4 w-4 text-amber-600" />
                <span>{t('marketing.resetMatchLinkTitle')}</span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('marketing.resetMatchLinkDesc', { guest: confirmResetLead.guestName })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setConfirmResetLead(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="default"
                size="sm"
                disabled={rotatingLeadId === confirmResetLead.id}
                onClick={async () => {
                  const targetLead = confirmResetLead;
                  setRotatingLeadId(targetLead.id);
                  try {
                    const res = await rotateGuestMatchLinkAction(targetLead.id);
                    if (!res.success || !res.data) {
                      toast.error(res.error || t('marketing.rotateMatchFailed'));
                      return;
                    }
                    const cleanDigits = res.data.whatsappNumber.replace(/\D/g, '');
                    const msg = `Hi ${res.data.guestName}, here is your updated private event photo gallery link from ${studioName}: ${res.data.matchUrl}`;
                    navigator.clipboard?.writeText(res.data.matchUrl).catch(() => {});
                    window.open(
                      `https://wa.me/${cleanDigits}?text=${encodeURIComponent(msg)}`,
                      '_blank',
                      'noopener,noreferrer'
                    );
                    setLeads((prev) =>
                      prev.map((row) =>
                        row.id === targetLead.id
                          ? { ...row, photoReadyNotifiedAt: res.data!.photoReadyNotifiedAt }
                          : row
                      )
                    );
                    setConfirmResetLead(null);
                    toast.success(t('marketing.rotateMatchSuccessToast'));
                  } finally {
                    setRotatingLeadId(null);
                  }
                }}
              >
                {t('marketing.confirmResetLinkBtn')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

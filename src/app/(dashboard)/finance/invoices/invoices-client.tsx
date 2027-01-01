'use client';

import React, { useState, useMemo, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { formatMoney } from '@/lib/currency';
import { toast } from 'sonner';
import { PaymentMethod, InvoiceStatus, AccountType } from '@prisma/client';
import { recordPaymentAction } from '@/actions/finance.actions';
import {
  listManualPaymentClaimsAction,
  reviewManualPaymentClaimAction,
  type ManualPaymentClaimRowDTO,
} from '@/actions/manual-payment-claim.actions';
import { CreditNoteModal } from '@/features/finance/components/CreditNoteModal';

import {
  Receipt,
  Search,
  Filter,
  DollarSign,
  CreditCard,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Clock,
  Building2,
  FileText,
  Download,
  ExternalLink,
  ChevronRight,
  TrendingUp,
  Percent,
  Calendar,
  Layers,
  Sparkles,
  RefreshCw,
  Plus,
  Loader2,
  Check,
  Printer,
  Landmark,
  ArrowRight,
  AlertTriangle,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { StudioPaymentDetailsCard } from '@/components/finance/studio-payment-details-card';
import { hasPaymentDetails } from '@/lib/validations/payment-details.schema';
import { detectDocumentFinancialAnomaly, normalizePricingMode, resolveQuotationCode } from '@/lib/finance/pricing-calculator';
import { useTranslation } from '@/providers/i18n-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface InvoicesClientProps {
  initialInvoices: any[];
  tenantInfo: any;
  sourceAccounts: Array<{ id: string; name: string; code: string | null; type: AccountType }>;
  canManagePaymentClaims?: boolean;
  initialPaymentClaims?: ManualPaymentClaimRowDTO[];
}

export function InvoicesClient({
  initialInvoices,
  tenantInfo,
  sourceAccounts,
  canManagePaymentClaims = false,
  initialPaymentClaims = [],
}: InvoicesClientProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const [invoices, setInvoices] = useState<any[]>(initialInvoices);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'NEWEST' | 'AMOUNT_DESC' | 'BALANCE_DESC'>('NEWEST');
  const [isRefreshing, startRefreshTransition] = useTransition();

  // Modals state
  const [creditNoteModalOpen, setCreditNoteModalOpen] = useState(false);
  const [selectedInvoiceForCredit, setSelectedInvoiceForCredit] = useState<any | null>(null);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedInvoiceForPayment, setSelectedInvoiceForPayment] = useState<any | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.UPI);
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [paymentNotes, setPaymentNotes] = useState<string>('');
  const [isSubmittingPayment, startPaymentTransition] = useTransition();
  const [selectedInvoiceForPrint, setSelectedInvoiceForPrint] = useState<any | null>(null);

  // Manual Payment Claims verification queue state (RBAC-gated)
  const [claims, setClaims] = useState<ManualPaymentClaimRowDTO[]>(initialPaymentClaims);
  const [claimFilter, setClaimFilter] = useState<'AWAITING_VERIFICATION' | 'APPROVED' | 'REJECTED' | 'ALL'>('AWAITING_VERIFICATION');
  const [claimsExpanded, setClaimsExpanded] = useState<boolean>(
    () => initialPaymentClaims.some((c) => c.status === 'AWAITING_VERIFICATION')
  );
  const [claimToApprove, setClaimToApprove] = useState<ManualPaymentClaimRowDTO | null>(null);
  const [approveAmountInr, setApproveAmountInr] = useState<string>('');
  const [claimToReject, setClaimToReject] = useState<ManualPaymentClaimRowDTO | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [isReviewingClaim, startReviewClaimTransition] = useTransition();

  const awaitingClaimsCount = useMemo(
    () => claims.filter((c) => c.status === 'AWAITING_VERIFICATION').length,
    [claims]
  );

  const filteredClaims = useMemo(() => {
    if (claimFilter === 'ALL') return claims;
    return claims.filter((c) => c.status === claimFilter);
  }, [claims, claimFilter]);

  const handleConfirmApproveClaim = (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimToApprove) return;
    const amt = Number(approveAmountInr);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error(t('bookings.toastInvalidAmount'));
      return;
    }

    startReviewClaimTransition(async () => {
      const res = await reviewManualPaymentClaimAction({
        claimId: claimToApprove.id,
        decision: 'APPROVE',
        approvedAmountInr: amt,
      });

      if (res.success) {
        toast.success(t('invoices.claims.toastApproved'));
        setClaimToApprove(null);
        const refreshed = await listManualPaymentClaimsAction('ALL');
        if (refreshed.success && refreshed.data) {
          setClaims(refreshed.data);
        }
        router.refresh();
      } else {
        toast.error(res.error || t('invoices.claims.toastFailed'));
      }
    });
  };

  const handleConfirmRejectClaim = (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimToReject) return;

    startReviewClaimTransition(async () => {
      const res = await reviewManualPaymentClaimAction({
        claimId: claimToReject.id,
        decision: 'REJECT',
        rejectionReason: rejectReason.trim() || undefined,
      });

      if (res.success) {
        toast.success(t('invoices.claims.toastRejected'));
        setClaimToReject(null);
        setRejectReason('');
        const refreshed = await listManualPaymentClaimsAction('ALL');
        if (refreshed.success && refreshed.data) {
          setClaims(refreshed.data);
        }
        router.refresh();
      } else {
        toast.error(res.error || t('invoices.claims.toastFailed'));
      }
    });
  };

  const studioDisplayName = tenantInfo?.tradeName || tenantInfo?.companyLegalName || tenantInfo?.name || 'Studio';
  const studioHasBankDetails = hasPaymentDetails(tenantInfo?.bankDetails);

  // Executive KPI Aggregations
  const summary = useMemo(() => {
    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalBalanceDue = 0;
    let totalTaxBilled = 0;
    let overdueCount = 0;
    let activeInvoicesCount = 0;

    const now = new Date();

    invoices.forEach((inv) => {
      const grandTotal = Number(inv.grandTotal || 0);
      const paid = Number(inv.paidAmount || 0);
      const balance = Number(inv.balanceDue || 0);
      const tax =
        Number(inv.cgstAmount || 0) + Number(inv.sgstAmount || 0) + Number(inv.igstAmount || 0);

      if (inv.status !== 'CANCELLED') {
        totalInvoiced += grandTotal;
        totalPaid += paid;
        totalBalanceDue += balance;
        totalTaxBilled += tax;
        activeInvoicesCount += 1;

        if (balance > 0 && inv.dueDate && new Date(inv.dueDate) < now) {
          overdueCount += 1;
        }
      }
    });

    const collectionRate =
      totalInvoiced > 0 ? Math.round((totalPaid / totalInvoiced) * 100) : 0;

    return {
      totalInvoiced,
      totalPaid,
      totalBalanceDue,
      totalTaxBilled,
      overdueCount,
      activeInvoicesCount,
      collectionRate,
    };
  }, [invoices]);

  // Filter & Sort Invoices
  const filteredInvoices = useMemo(() => {
    const list = invoices.filter((inv) => {
      // 1. Status Filter
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'UNPAID') {
          if (inv.status !== 'UNPAID' && inv.status !== 'SENT') return false;
        } else if (statusFilter === 'PARTIAL') {
          if (inv.status !== 'PARTIALLY_PAID' && inv.status !== 'PARTIAL') return false;
        } else if (statusFilter === 'PAID') {
          if (inv.status !== 'PAID') return false;
        } else if (statusFilter === 'CANCELLED') {
          if (inv.status !== 'CANCELLED') return false;
        }
      }

      // 2. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const invNum = (inv.invoiceNumber || '').toLowerCase();
        const custName = `${inv.customer?.firstName || ''} ${inv.customer?.lastName || ''}`.toLowerCase();
        const company = (inv.customer?.companyName || '').toLowerCase();
        const quoteId = (inv.quotation?.id || '').toLowerCase();
        const quoteCode = (resolveQuotationCode(inv.quotation) || '').toLowerCase();
        const phone = (inv.customer?.phone || '').toLowerCase();

        return (
          invNum.includes(q) ||
          custName.includes(q) ||
          company.includes(q) ||
          quoteId.includes(q) ||
          quoteCode.includes(q) ||
          phone.includes(q)
        );
      }

      return true;
    });

    // Sort
    list.sort((a, b) => {
      if (sortBy === 'AMOUNT_DESC') {
        return Number(b.grandTotal || 0) - Number(a.grandTotal || 0);
      }
      if (sortBy === 'BALANCE_DESC') {
        return Number(b.balanceDue || 0) - Number(a.balanceDue || 0);
      }
      // NEWEST
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    return list;
  }, [invoices, statusFilter, searchQuery, sortBy]);

  // Open Payment Modal
  const handleOpenPayment = (inv: any) => {
    setSelectedInvoiceForPayment(inv);
    setPaymentAmount(String(Number(inv.balanceDue || 0)));
    setPaymentMethod(PaymentMethod.UPI);
    setTransactionRef('');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setPaymentNotes('');
    setPaymentModalOpen(true);
  };

  // Submit Payment
  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoiceForPayment) return;

    const numAmount = parseFloat(paymentAmount);
    if (!numAmount || numAmount <= 0) {
      toast.error(t('bookings.toastInvalidAmount'));
      return;
    }

    startPaymentTransition(async () => {
      try {
        const res = await recordPaymentAction({
          invoiceId: selectedInvoiceForPayment.id,
          amount: numAmount,
          paymentMethod,
          transactionRef: transactionRef.trim() || undefined,
          notes: paymentNotes.trim() || undefined,
          paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
        });

        if (res.success) {
          toast.success(t('bookings.toastPaymentRecorded'));
          setPaymentModalOpen(false);
          router.refresh();
        } else {
          toast.error(res.error || t('bookings.toastPaymentFailed'));
        }
      } catch (err: any) {
        toast.error(err.message || t('bookings.toastPaymentFailed'));
      }
    });
  };

  // Open Credit Note Modal
  const handleOpenCreditNote = (inv: any) => {
    setSelectedInvoiceForCredit(inv);
    setCreditNoteModalOpen(true);
  };

  // Export Filtered to CSV
  const handleExportCSV = () => {
    if (filteredInvoices.length === 0) {
      toast.error(t('invoices.toastNoExport'));
      return;
    }

    const headers = [
      'Invoice Number',
      'Issue Date',
      'Due Date',
      'Customer Name',
      'Company',
      'Customer GSTIN',
      'Place of Supply',
      'Subtotal',
      'Tax Amount',
      'Grand Total',
      'Paid Amount',
      'Balance Due',
      'Status',
    ];

    const rows = filteredInvoices.map((inv) => [
      `"${inv.invoiceNumber}"`,
      `"${inv.issueDate ? format(new Date(inv.issueDate), 'yyyy-MM-dd') : ''}"`,
      `"${inv.dueDate ? format(new Date(inv.dueDate), 'yyyy-MM-dd') : ''}"`,
      `"${inv.customer?.firstName || ''} ${inv.customer?.lastName || ''}"`.trim(),
      `"${inv.customer?.companyName || ''}"`,
      `"${inv.customer?.gstin || ''}"`,
      `"${inv.placeOfSupply || ''}"`,
      Number(inv.subtotal || 0).toFixed(2),
      Number(inv.taxAmount || 0).toFixed(2),
      Number(inv.grandTotal || 0).toFixed(2),
      Number(inv.paidAmount || 0).toFixed(2),
      Number(inv.balanceDue || 0).toFixed(2),
      `"${inv.status}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Pratima_ERP_Invoices_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(t('invoices.toastCsvDownloaded'));
  };

  // Status Badge Helper
  const renderStatusBadge = (status: string, forceEnglish = false) => {
    switch (status) {
      case 'PAID':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-semibold">
            <CheckCircle2 className="w-3 h-3 mr-1" />
            {forceEnglish ? 'Paid' : t('common.status.paid')}
          </Badge>
        );
      case 'PARTIALLY_PAID':
      case 'PARTIAL':
        return (
          <Badge className="bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-semibold">
            <Clock className="w-3 h-3 mr-1" />
            {forceEnglish ? 'Partially Paid' : t('invoices.statusPartiallyPaid')}
          </Badge>
        );
      case 'UNPAID':
      case 'SENT':
        return (
          <Badge className="bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950 dark:text-rose-300 text-[10px] font-semibold">
            <AlertCircle className="w-3 h-3 mr-1" />
            {forceEnglish ? 'Unpaid' : t('common.status.unpaid')}
          </Badge>
        );
      case 'CANCELLED':
        return (
          <Badge variant="outline" className="text-gray-500 border-gray-300 text-[10px] font-semibold">
            {forceEnglish ? 'Cancelled' : t('common.status.cancelled')}
          </Badge>
        );
      default:
        return <Badge variant="secondary" className="text-[10px]">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-3xl font-bold tracking-tight">{t('invoices.pageTitle')}</h2>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-xs">
              {t('invoices.engineBadge')}
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            {t('invoices.pageSubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/settings/payments"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border text-xs font-medium hover:bg-muted transition-colors"
          >
            <Landmark className="w-3.5 h-3.5 text-primary" />
            <span>{studioHasBankDetails ? t('invoices.bankUpiSettings') : t('invoices.addBankUpi')}</span>
          </Link>
          <Button variant="outline" size="sm" onClick={handleExportCSV} className="text-xs">
            <Download className="w-3.5 h-3.5 mr-1" />
            {t('invoices.exportCsv')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              startRefreshTransition(async () => {
                if (canManagePaymentClaims) {
                  const refreshed = await listManualPaymentClaimsAction('ALL');
                  if (refreshed.success && refreshed.data) {
                    setClaims(refreshed.data);
                  }
                }
                router.refresh();
                toast.success(t('invoices.toastRefreshed'));
              });
            }}
            disabled={isRefreshing}
            className="text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isRefreshing ? 'animate-spin' : ''}`} />
            {t('invoices.refresh')}
          </Button>
        </div>
      </div>

      {!studioHasBankDetails && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Landmark className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong className="text-foreground">{t('invoices.missingBankTitle')}</strong> — {t('invoices.missingBankDesc')}
            </span>
          </div>
          <Link
            href="/settings/payments"
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline shrink-0"
          >
            <span>{t('invoices.addBankUpiDetails')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* KPI Financial Overview Header */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase flex items-center justify-between">
              <span>{t('invoices.kpiTotalInvoiced')}</span>
              <Receipt className="h-4 w-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 px-4">
            <div className="text-2xl font-bold text-foreground font-mono" suppressHydrationWarning>
              {formatMoney(summary.totalInvoiced)}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('invoices.activeInvoicesSub', { count: summary.activeInvoicesCount })}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase flex items-center justify-between">
              <span>{t('invoices.kpiOutstandingAr')}</span>
              <AlertCircle className="h-4 w-4 text-rose-500" />
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 px-4">
            <div className="text-2xl font-bold text-rose-600 dark:text-rose-400 font-mono" suppressHydrationWarning>
              {formatMoney(summary.totalBalanceDue)}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {summary.overdueCount > 0 ? (
                <span className="text-rose-600 font-medium">
                  {summary.overdueCount === 1
                    ? t('invoices.overdueCountSingle')
                    : t('invoices.overdueCountPlural', { count: summary.overdueCount })}
                </span>
              ) : (
                t('invoices.zeroOverdue')
              )}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase flex items-center justify-between">
              <span>{t('invoices.kpiCollections')}</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 px-4">
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono" suppressHydrationWarning>
              {formatMoney(summary.totalPaid)}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('invoices.collectionRateSub', { pct: summary.collectionRate })}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase flex items-center justify-between">
              <span>{t('invoices.kpiGstBilled')}</span>
              <Percent className="h-4 w-4 text-amber-500" />
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 px-4">
            <div className="text-2xl font-bold text-foreground font-mono" suppressHydrationWarning>
              {formatMoney(summary.totalTaxBilled)}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('invoices.gstLedgersSub')}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Pending Payment Verifications (UTR Claims) — Owner / Admin / Finance RBAC only */}
      {canManagePaymentClaims && (
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="py-3.5 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                <CardTitle className="text-sm font-bold">{t('invoices.claims.sectionTitle')}</CardTitle>
                {awaitingClaimsCount > 0 && (
                  <Badge className="bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-bold">
                    {t('invoices.claims.awaitingBadge', { count: awaitingClaimsCount })}
                  </Badge>
                )}
              </div>
              <CardDescription className="text-xs">
                {t('invoices.claims.sectionSubtitle')}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setClaimsExpanded((prev) => !prev)}
                className="h-7 text-xs"
              >
                {claimsExpanded ? 'Hide' : 'View'} ({claims.length})
              </Button>
            </div>
          </CardHeader>

          {claimsExpanded && (
            <CardContent className="p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['AWAITING_VERIFICATION', 'APPROVED', 'REJECTED', 'ALL'] as const).map((statusKey) => {
                  const label =
                    statusKey === 'AWAITING_VERIFICATION'
                      ? t('invoices.claims.filterAwaiting')
                      : statusKey === 'APPROVED'
                      ? t('invoices.claims.filterApproved')
                      : statusKey === 'REJECTED'
                      ? t('invoices.claims.filterRejected')
                      : t('invoices.claims.filterAll');
                  return (
                    <Button
                      key={statusKey}
                      type="button"
                      size="sm"
                      variant={claimFilter === statusKey ? 'default' : 'outline'}
                      onClick={() => setClaimFilter(statusKey)}
                      className="h-7 text-xs"
                    >
                      {label}
                    </Button>
                  );
                })}
              </div>

              {filteredClaims.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">
                  {t('invoices.claims.emptyAwaiting')}
                </p>
              ) : (
                <div className="overflow-x-auto border rounded-lg">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        <TableHead className="text-xs font-semibold">{t('invoices.claims.colClaimNum')}</TableHead>
                        <TableHead className="text-xs font-semibold">{t('invoices.claims.colSource')}</TableHead>
                        <TableHead className="text-xs font-semibold">{t('invoices.claims.colClientPayer')}</TableHead>
                        <TableHead className="text-xs font-semibold">{t('invoices.claims.colMethodUtr')}</TableHead>
                        <TableHead className="text-xs font-semibold text-right">{t('invoices.claims.colAmount')}</TableHead>
                        <TableHead className="text-xs font-semibold">{t('invoices.claims.colStatus')}</TableHead>
                        <TableHead className="text-xs font-semibold text-right">{t('invoices.claims.colActions')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredClaims.map((claim) => (
                        <TableRow key={claim.id} className="text-xs">
                          <TableCell className="font-mono font-semibold">
                            <div>{claim.claimNumber}</div>
                            <div className="text-[10px] text-muted-foreground font-sans" suppressHydrationWarning>
                              {format(new Date(claim.submittedAt), 'dd MMM yyyy, HH:mm')}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[10px] font-semibold">
                              {claim.sourceType}
                            </Badge>
                            <div className="text-[11px] font-mono text-muted-foreground mt-0.5">
                              {claim.invoiceNumber || claim.bookingNumber || claim.quotationCode || '—'}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold">{claim.clientDisplayName || claim.payerName}</div>
                            {claim.payerName !== claim.clientDisplayName && (
                              <div className="text-[10px] text-muted-foreground">Payer: {claim.payerName}</div>
                            )}
                            {claim.payerPhone && (
                              <div className="text-[10px] text-muted-foreground">{claim.payerPhone}</div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold">{claim.paymentMethod}</div>
                            <div className="font-mono text-[11px] text-primary select-all">{claim.utrReference}</div>
                            {claim.payerNote && (
                              <div className="text-[10px] text-muted-foreground max-w-[200px] truncate" title={claim.payerNote}>
                                {claim.payerNote}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono font-bold">
                            {formatMoney(claim.amountPaise / 100)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={
                                claim.status === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px]'
                                  : claim.status === 'REJECTED'
                                  ? 'bg-rose-100 text-rose-800 border-rose-300 text-[10px]'
                                  : 'bg-amber-100 text-amber-800 border-amber-300 text-[10px]'
                              }
                            >
                              {claim.status}
                            </Badge>
                            {claim.status === 'REJECTED' && claim.rejectionReason && (
                              <div className="text-[10px] text-rose-600 max-w-[160px] truncate mt-0.5" title={claim.rejectionReason}>
                                {claim.rejectionReason}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {claim.status === 'AWAITING_VERIFICATION' ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => {
                                    setClaimToApprove(claim);
                                    setApproveAmountInr((claim.amountPaise / 100).toFixed(2));
                                  }}
                                  className="h-7 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                                >
                                  <Check className="w-3 h-3 mr-1" />
                                  {t('invoices.claims.approveBtn')}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setClaimToReject(claim);
                                    setRejectReason('');
                                  }}
                                  className="h-7 px-2 text-[11px] text-rose-600 border-rose-300 hover:bg-rose-50"
                                >
                                  <XCircle className="w-3 h-3 mr-1" />
                                  {t('invoices.claims.rejectBtn')}
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-muted-foreground font-mono">
                                {claim.recordedPaymentId ? 'Recorded' : 'Closed'}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          )}
        </Card>
      )}

      {/* Filter Tabs and Search Bar */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <Tabs value={statusFilter} onValueChange={setStatusFilter} className="w-full md:w-auto">
            <TabsList className="grid grid-cols-5 w-full md:w-auto text-xs">
              <TabsTrigger value="ALL" className="text-xs">{t('invoices.filterAll')}</TabsTrigger>
              <TabsTrigger value="UNPAID" className="text-xs">{t('common.status.unpaid')}</TabsTrigger>
              <TabsTrigger value="PARTIAL" className="text-xs">{t('common.status.partial')}</TabsTrigger>
              <TabsTrigger value="PAID" className="text-xs">{t('common.status.paid')}</TabsTrigger>
              <TabsTrigger value="CANCELLED" className="text-xs">{t('common.status.cancelled')}</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex items-center gap-2 flex-1 md:max-w-md ml-auto">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={t('invoices.searchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 text-xs h-9"
              />
            </div>

            <Select
              value={sortBy}
              onValueChange={(val: any) => {
                if (val) setSortBy(val);
              }}
            >
              <SelectTrigger className="w-[150px] text-xs h-9">
                <SelectValue placeholder={t('invoices.sortByPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NEWEST" className="text-xs">{t('invoices.sortNewest')}</SelectItem>
                <SelectItem value="AMOUNT_DESC" className="text-xs">{t('invoices.sortAmountDesc')}</SelectItem>
                <SelectItem value="BALANCE_DESC" className="text-xs">{t('invoices.sortBalanceDesc')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Global Invoices Table */}
        <Card className="shadow-xs overflow-hidden">
          <CardContent className="p-0">
            {filteredInvoices.length === 0 ? (
              <div className="py-16 text-center space-y-2 text-muted-foreground">
                <Receipt className="w-10 h-10 mx-auto opacity-30" />
                <p className="text-sm font-semibold">{t('invoices.emptyTitle')}</p>
                <p className="text-xs max-w-sm mx-auto">
                  {t('invoices.emptyDesc')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead className="font-semibold text-xs">{t('invoices.colInvoiceNum')}</TableHead>
                      <TableHead className="font-semibold text-xs">{t('invoices.colCustomer')}</TableHead>
                      <TableHead className="font-semibold text-xs">{t('invoices.colDates')}</TableHead>
                      <TableHead className="font-semibold text-xs">{t('invoices.colStatus')}</TableHead>
                      <TableHead className="font-semibold text-xs text-right">{t('invoices.colTaxGst')}</TableHead>
                      <TableHead className="font-semibold text-xs text-right">{t('invoices.colGrandTotal')}</TableHead>
                      <TableHead className="font-semibold text-xs text-right">{t('invoices.colBalanceDue')}</TableHead>
                      <TableHead className="font-semibold text-xs text-center w-32">{t('common.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredInvoices.map((inv) => {
                      const grandTotal = Number(inv.grandTotal || 0);
                      const paidAmount = Number(inv.paidAmount || 0);
                      const balanceDue = Number(inv.balanceDue || 0);
                      const taxTotal =
                        Number(inv.cgstAmount || 0) +
                        Number(inv.sgstAmount || 0) +
                        Number(inv.igstAmount || 0);
                      const isOverdue =
                        balanceDue > 0 && inv.dueDate && new Date(inv.dueDate) < new Date();
                      const customerName =
                        `${inv.customer?.firstName || ''} ${inv.customer?.lastName || ''}`.trim() ||
                        t('invoices.directClient');

                      return (
                        <TableRow key={inv.id} className="hover:bg-muted/30">
                          <TableCell className="font-mono text-xs font-bold text-primary">
                            <div>{inv.invoiceNumber}</div>
                            {inv.quotation && (
                              <Link
                                href={`/sales/quotations/${inv.quotation.id}`}
                                className="text-[10px] text-muted-foreground hover:text-primary hover:underline font-mono font-normal block"
                              >
                                {resolveQuotationCode(inv.quotation) || `Quote #${inv.quotation.id?.slice(0, 8)}`}
                              </Link>
                            )}
                          </TableCell>

                          <TableCell className="text-xs">
                            <div className="font-medium text-foreground">{customerName}</div>
                            <div className="text-[10px] text-muted-foreground flex items-center gap-1.5">
                              {inv.customer?.companyName && <span>{inv.customer.companyName} •</span>}
                              <span>{inv.customer?.phone || t('bookings.noPhone')}</span>
                            </div>
                          </TableCell>

                          <TableCell className="text-xs" suppressHydrationWarning>
                            <div className="text-muted-foreground">
                              {inv.issueDate ? format(new Date(inv.issueDate), 'dd MMM yyyy') : '—'}
                            </div>
                            {inv.dueDate && (
                              <div
                                className={`text-[10px] ${
                                  isOverdue ? 'text-rose-600 font-semibold' : 'text-muted-foreground'
                                }`}
                              >
                                {t('invoices.dueDatePrefix', { date: format(new Date(inv.dueDate), 'dd MMM yyyy') })}
                                {isOverdue && ` ${t('invoices.overdueTag')}`}
                              </div>
                            )}
                          </TableCell>

                          <TableCell>{renderStatusBadge(inv.status)}</TableCell>

                          <TableCell className="text-right text-xs font-mono text-muted-foreground" suppressHydrationWarning>
                            <div>{taxTotal > 0 ? formatMoney(taxTotal) : '₹0.00'}</div>
                            <div className="text-[10px]">
                              {inv.isInterState ? 'IGST' : 'CGST+SGST'}
                            </div>
                          </TableCell>

                          <TableCell className="text-right text-xs font-mono font-semibold text-foreground" suppressHydrationWarning>
                            {formatMoney(grandTotal)}
                          </TableCell>

                          <TableCell className="text-right text-xs font-mono font-bold" suppressHydrationWarning>
                            <div className={balanceDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600'}>
                              {formatMoney(balanceDue)}
                            </div>
                            {paidAmount > 0 && (
                              <div className="text-[10px] text-muted-foreground font-normal">
                                {t('invoices.paidPrefix', { amount: formatMoney(paidAmount) })}
                              </div>
                            )}
                          </TableCell>

                          <TableCell className="text-center">
                            <div className="flex items-center justify-center gap-1">
                              {inv.status !== 'CANCELLED' && balanceDue > 0 && (
                                <Button
                                  size="xs"
                                  onClick={() => handleOpenPayment(inv)}
                                  className="h-7 px-2 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                                  title={t('invoices.recordPaymentTooltip')}
                                >
                                  <CreditCard className="w-3 h-3 mr-1" />
                                  {t('bookings.payBtn')}
                                </Button>
                              )}

                              {inv.status !== 'CANCELLED' && (
                                <Button
                                  size="xs"
                                  variant="outline"
                                  onClick={() => handleOpenCreditNote(inv)}
                                  className="h-7 px-2 text-[11px] border-rose-500/30 text-rose-600 hover:bg-rose-50"
                                  title={t('invoices.creditNoteTooltip')}
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </Button>
                              )}

                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => setSelectedInvoiceForPrint(inv)}
                                className="h-7 px-2 text-[11px]"
                                title={t('invoices.printQrTooltip')}
                              >
                                <Printer className="w-3 h-3" />
                              </Button>

                              {inv.customerId && (
                                <Link
                                  href={`/customers/${inv.customerId}`}
                                  className="inline-flex items-center justify-center h-7 w-7 rounded-md border text-muted-foreground hover:text-foreground hover:bg-muted"
                                  title={t('leads.customer360')}
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </Link>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Record Payment Dialog */}
      <Dialog open={paymentModalOpen} onOpenChange={setPaymentModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-primary" />
              {t('invoices.payModalTitle')}
            </DialogTitle>
            <DialogDescription>
              {t('invoices.payModalDesc')}{' '}
              <strong className="font-mono text-foreground">
                {selectedInvoiceForPayment?.invoiceNumber}
              </strong>
              .
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitPayment} className="space-y-4 py-2">
            <div className="bg-muted/40 p-3 rounded-lg border text-xs flex justify-between items-center">
              <div>
                <span className="text-muted-foreground block text-[11px]">{t('invoices.outstandingDue')}</span>
                <span className="font-mono font-bold text-rose-600 text-sm" suppressHydrationWarning>
                  {formatMoney(Number(selectedInvoiceForPayment?.balanceDue || 0))}
                </span>
              </div>
              <div className="text-right">
                <span className="text-muted-foreground block text-[11px]">{t('invoices.colCustomer')}</span>
                <span className="font-medium text-foreground">
                  {selectedInvoiceForPayment?.customer?.firstName}{' '}
                  {selectedInvoiceForPayment?.customer?.lastName || ''}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="payAmount" className="text-xs font-semibold">
                  {t('invoices.amountReceivedLabel')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="payAmount"
                  type="number"
                  min="1"
                  step="0.01"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="text-xs font-mono h-9"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="payMethod" className="text-xs font-semibold">
                  {t('bookings.paymentMode')}
                </Label>
                <Select
                  value={paymentMethod}
                  onValueChange={(val: any) => {
                    if (val) setPaymentMethod(val as PaymentMethod);
                  }}
                >
                  <SelectTrigger id="payMethod" className="text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={PaymentMethod.UPI} className="text-xs">{t('bookings.paymentMethods.upiQr')}</SelectItem>
                    <SelectItem value={PaymentMethod.BANK_TRANSFER} className="text-xs">{t('bookings.paymentMethods.bankTransferNeft')}</SelectItem>
                    <SelectItem value={PaymentMethod.CASH} className="text-xs">{t('bookings.paymentMethods.cash')}</SelectItem>
                    <SelectItem value={PaymentMethod.CARD} className="text-xs">{t('bookings.paymentMethods.card')}</SelectItem>
                    <SelectItem value={PaymentMethod.CHEQUE} className="text-xs">{t('bookings.paymentMethods.cheque')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="payDate" className="text-xs font-semibold">
                  {t('bookings.paymentDate')}
                </Label>
                <Input
                  id="payDate"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="payRef" className="text-xs font-semibold">
                  {t('invoices.txnRefUtr')}
                </Label>
                <Input
                  id="payRef"
                  placeholder={t('invoices.txnRefPlaceholder')}
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  className="text-xs font-mono h-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="payNotes" className="text-xs font-semibold">
                {t('invoices.payNotesLabel')}
              </Label>
              <Input
                id="payNotes"
                placeholder={t('invoices.payNotesPlaceholder')}
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                className="text-xs h-9"
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPaymentModalOpen(false)}
                disabled={isSubmittingPayment}
                className="text-xs"
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={isSubmittingPayment || !paymentAmount || Number(paymentAmount) <= 0}
                className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                {isSubmittingPayment ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                    {t('invoices.recordingPayment')}
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5 mr-1" />
                    {t('invoices.postReceiptBtn')}
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Credit Note Modal */}
      <CreditNoteModal
        isOpen={creditNoteModalOpen}
        onClose={() => {
          setCreditNoteModalOpen(false);
          setSelectedInvoiceForCredit(null);
        }}
        invoice={selectedInvoiceForCredit}
        onSuccess={() => {
          router.refresh();
        }}
      />

      {/* Printable Invoice View & Payment QR Dialog */}
      <Dialog
        open={Boolean(selectedInvoiceForPrint)}
        onOpenChange={(open) => {
          if (!open) setSelectedInvoiceForPrint(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto print:max-w-none print:border-none print:shadow-none">
          {selectedInvoiceForPrint && (() => {
            const inv = selectedInvoiceForPrint;
            const linkedPricingMode = normalizePricingMode(
              inv.quotation?.pricingMode || inv.quotation?.quotationRevisions?.[0]?.pricingMode
            );
            const isLumpSumInvoice = linkedPricingMode === 'LUMP_SUM';
            const invSubtotal = Number(inv.subtotal || 0);
            const invDiscount = Number(inv.discountAmount || 0);
            const invCgst = Number(inv.cgstAmount || 0);
            const invSgst = Number(inv.sgstAmount || 0);
            const invIgst = Number(inv.igstAmount || 0);
            const invTax = Number(inv.taxAmount || 0) || (invCgst + invSgst + invIgst);
            const invRoundOff = Number(inv.roundOff || 0);
            const invGrandTotal = Number(inv.grandTotal || 0);
            const invPaid = Number(inv.paidAmount || 0);
            const invDue = Number(inv.balanceDue || 0);
            const invItems = Array.isArray(inv.items) ? inv.items : [];
            const invAnomaly = detectDocumentFinancialAnomaly({
              pricingMode: linkedPricingMode,
              lumpSumAmount:
                inv.quotation?.lumpSumAmount ??
                inv.quotation?.quotationRevisions?.[0]?.lumpSumAmount,
              subtotal: invSubtotal,
              discountAmount: invDiscount,
              taxAmount: invTax,
              roundOff: invRoundOff,
              grandTotal: invGrandTotal,
              items: invItems,
            });

            return (
              <div className="space-y-5 text-xs">
                <DialogHeader className="print:hidden">
                  <div className="flex items-center justify-between gap-2 pr-6">
                    <div>
                      <DialogTitle className="text-base font-bold">
                        {t('invoices.printModalTitle', { number: inv.invoiceNumber })}
                      </DialogTitle>
                      <DialogDescription className="text-xs">
                        {studioDisplayName} • {inv.customer?.firstName} {inv.customer?.lastName || ''}
                      </DialogDescription>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        if (typeof window !== 'undefined') window.print();
                      }}
                      className="h-8 text-xs gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{t('invoices.printPdfBtn')}</span>
                    </Button>
                  </div>
                </DialogHeader>

                {/* Printable Invoice Header */}
                <div className="p-4 rounded-xl border bg-muted/20 flex flex-col sm:flex-row justify-between gap-3">
                  <div>
                    <h3 className="text-base font-extrabold text-foreground">{studioDisplayName}</h3>
                    {tenantInfo?.address && <p className="text-muted-foreground">{tenantInfo.address}</p>}
                    {(tenantInfo?.phone || tenantInfo?.email) && (
                      <p className="text-muted-foreground">
                        {[tenantInfo?.phone, tenantInfo?.email].filter(Boolean).join(' • ')}
                      </p>
                    )}
                    {tenantInfo?.gstNumber && (
                      <p className="font-mono font-semibold text-foreground mt-1">
                        GSTIN: {tenantInfo.gstNumber}
                      </p>
                    )}
                  </div>
                  <div className="sm:text-right space-y-0.5">
                    <div className="font-mono text-sm font-bold text-foreground">
                      #{inv.invoiceNumber}
                    </div>
                    <div className="text-muted-foreground">
                      Issued: {inv.issueDate ? format(new Date(inv.issueDate), 'dd MMM yyyy') : '—'}
                    </div>
                    {inv.dueDate && (
                      <div className="text-muted-foreground">
                        Due: {format(new Date(inv.dueDate), 'dd MMM yyyy')}
                      </div>
                    )}
                    <div className="pt-1">{renderStatusBadge(inv.status, true)}</div>
                  </div>
                </div>

                {/* Bill To */}
                <div className="p-3 rounded-lg border flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                      Billed To
                    </span>
                    <span className="font-semibold text-foreground">
                      {inv.customer?.companyName ||
                        `${inv.customer?.firstName || ''} ${inv.customer?.lastName || ''}`.trim()}
                    </span>
                    {inv.customer?.phone && (
                      <span className="block text-muted-foreground">{inv.customer.phone}</span>
                    )}
                  </div>
                  {inv.customer?.gstin && (
                    <div className="text-right">
                      <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                        Customer GSTIN
                      </span>
                      <span className="font-mono font-semibold">{inv.customer.gstin}</span>
                    </div>
                  )}
                </div>

                {invAnomaly.hasAnomaly && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2 print:hidden">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <div>
                      <p className="font-semibold">{t('invoices.anomalyNoticeTitle')}</p>
                      <p className="mt-0.5 opacity-90">{invAnomaly.reason}</p>
                    </div>
                  </div>
                )}

                {/* Line Items */}
                {invItems.length > 0 && (
                  <div className="border rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 border-b">
                        <tr>
                          <th className="py-2 px-3 text-left font-semibold">Description</th>
                          <th className="py-2 px-3 text-right font-semibold">Qty</th>
                          <th className="py-2 px-3 text-right font-semibold">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {invItems.map((item: any, idx: number) => (
                          <tr key={item.id || idx}>
                            <td className="py-2 px-3">{item.description || item.name || 'Service'}</td>
                            <td className="py-2 px-3 text-right font-mono">{item.quantity ?? 1}</td>
                            <td className="py-2 px-3 text-right font-mono font-medium">
                              {isLumpSumInvoice ? (
                                <Badge variant="secondary" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">Included</Badge>
                              ) : formatMoney(Number(item.totalPrice ?? item.unitPrice ?? 0))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Totals */}
                <div className="p-3.5 rounded-xl border bg-muted/20 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      {isLumpSumInvoice ? 'Package Amount (Lump-Sum)' : 'Subtotal'}
                    </span>
                    <span className="font-mono">{formatMoney(invSubtotal)}</span>
                  </div>
                  {invDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Discount</span>
                      <span className="font-mono">-{formatMoney(invDiscount)}</span>
                    </div>
                  )}
                  {invCgst > 0 && invSgst > 0 ? (
                    <>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">CGST</span>
                        <span className="font-mono">+{formatMoney(invCgst)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">SGST</span>
                        <span className="font-mono">+{formatMoney(invSgst)}</span>
                      </div>
                    </>
                  ) : invIgst > 0 ? (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">IGST</span>
                      <span className="font-mono">+{formatMoney(invIgst)}</span>
                    </div>
                  ) : invTax > 0 ? (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">GST Tax</span>
                      <span className="font-mono">+{formatMoney(invTax)}</span>
                    </div>
                  ) : null}
                  {invRoundOff !== 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Round Off</span>
                      <span className="font-mono">
                        {invRoundOff > 0 ? `+${formatMoney(invRoundOff)}` : formatMoney(invRoundOff)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm border-t pt-1.5">
                    <span>Grand Total</span>
                    <span className="font-mono">{formatMoney(invGrandTotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                    <span>Paid</span>
                    <span className="font-mono">{formatMoney(invPaid)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-amber-700 dark:text-amber-300 border-t pt-1.5">
                    <span>Balance Due</span>
                    <span className="font-mono">{formatMoney(invDue)}</span>
                  </div>
                </div>

                {/* Studio Receiving Bank & UPI QR Card */}
                <StudioPaymentDetailsCard
                  bankDetails={tenantInfo?.bankDetails}
                  studioName={studioDisplayName}
                  amount={invDue > 0 ? invDue : undefined}
                  amountLabel="Balance Due"
                  referenceNote={inv.invoiceNumber}
                  visibilityContext="invoice"
                  printFriendly
                />
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Approve Manual UTR Payment Claim Modal */}
      <Dialog open={Boolean(claimToApprove)} onOpenChange={(open) => !open && setClaimToApprove(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{t('invoices.claims.approveModalTitle')}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('invoices.claims.approveModalDesc', { claimNumber: claimToApprove?.claimNumber || '' })}
            </DialogDescription>
          </DialogHeader>
          {claimToApprove && (
            <form onSubmit={handleConfirmApproveClaim} className="space-y-3">
              <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Payer</span>
                  <span className="font-semibold">{claimToApprove.payerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Method / UTR</span>
                  <span className="font-mono font-semibold">
                    {claimToApprove.paymentMethod} • {claimToApprove.utrReference}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="approveAmountInr" className="text-xs font-semibold">
                  {t('invoices.claims.verifiedAmountLabel')}
                </Label>
                <Input
                  id="approveAmountInr"
                  type="number"
                  step="0.01"
                  min="1"
                  value={approveAmountInr}
                  onChange={(e) => setApproveAmountInr(e.target.value)}
                  className="h-9 text-xs font-mono"
                  required
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setClaimToApprove(null)}
                  disabled={isReviewingClaim}
                  className="text-xs"
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isReviewingClaim}
                  className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  {isReviewingClaim ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                  ) : null}
                  {t('invoices.claims.confirmApproveBtn', {
                    amount: formatMoney(Number(approveAmountInr || 0)),
                  })}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Reject Manual UTR Payment Claim Modal */}
      <Dialog open={Boolean(claimToReject)} onOpenChange={(open) => !open && setClaimToReject(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <XCircle className="w-4 h-4 text-rose-600" />
              <span>{t('invoices.claims.rejectModalTitle')}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('invoices.claims.rejectModalDesc', {
                claimNumber: claimToReject?.claimNumber || '',
                utr: claimToReject?.utrReference || '',
              })}
            </DialogDescription>
          </DialogHeader>
          {claimToReject && (
            <form onSubmit={handleConfirmRejectClaim} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="rejectReasonInput" className="text-xs font-semibold">
                  {t('invoices.claims.rejectReasonLabel')}
                </Label>
                <Input
                  id="rejectReasonInput"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder={t('invoices.claims.rejectReasonPlaceholder')}
                  className="h-9 text-xs"
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setClaimToReject(null)}
                  disabled={isReviewingClaim}
                  className="text-xs"
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isReviewingClaim}
                  className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                >
                  {t('invoices.claims.confirmRejectBtn')}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

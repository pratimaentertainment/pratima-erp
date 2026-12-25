'use client';

import React, { useState, useMemo, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import {
  Receipt,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  Plus,
  Calendar,
  FileText,
  DollarSign,
  Loader2,
  ArrowUpRight,
  ShieldCheck,
  Check,
  RotateCcw,
} from 'lucide-react';
import { PaymentMethod, InvoiceStatus } from '@prisma/client';
import { formatMoney } from '@/lib/currency';
import { detectDocumentFinancialAnomaly, normalizePricingMode, resolveQuotationCode } from '@/lib/finance/pricing-calculator';
import { recordPaymentAction } from '@/actions/finance.actions';
import { toast } from 'sonner';
import { useTranslation } from '@/providers/i18n-context';
import { CreditNoteModal } from './CreditNoteModal';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

const CREDIT_NOTE_REASON_KEYS: Record<string, string> = {
  CLIENT_DISCOUNT_ADJUSTMENT: 'invoices.creditNote.reasons.discount',
  EVENT_CANCELLED: 'invoices.creditNote.reasons.cancelled',
  POST_PRODUCTION_DEFICIENCY: 'invoices.creditNote.reasons.deficiency',
  OVERBILLING_CORRECTION: 'invoices.creditNote.reasons.overbilling',
  OTHER: 'invoices.creditNote.reasons.other',
};

export interface CustomerFinancePanelProps {
  customerId: string;
  customerName?: string;
  invoices?: any[];
  allPayments?: any[];
  creditNotes?: any[];
}

export function CustomerFinancePanel({
  customerId,
  customerName,
  invoices = [],
  allPayments = [],
  creditNotes = [],
}: CustomerFinancePanelProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const [isSubmittingPayment, startPaymentTransition] = useTransition();

  // Dialog State for Credit Note
  const [isCreditNoteModalOpen, setIsCreditNoteModalOpen] = useState(false);
  const [creditNoteTargetInvoice, setCreditNoteTargetInvoice] = useState<any | null>(null);

  // Compute aggregated credit notes
  const allCustomerCreditNotes = useMemo(() => {
    if (creditNotes && creditNotes.length > 0) return creditNotes;
    const list: any[] = [];
    invoices.forEach((inv: any) => {
      if (inv.creditNotes && Array.isArray(inv.creditNotes)) {
        list.push(...inv.creditNotes);
      }
    });
    return list;
  }, [creditNotes, invoices]);

  // Active invoice selection (defaults to latest/first invoice)
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(
    invoices[0]?.id || null
  );

  // Dialog State for Record Payment
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.UPI);
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [paymentNotes, setPaymentNotes] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Lifetime customer financial metrics across all invoices
  const totalInvoiced = invoices.reduce(
    (sum, inv) => sum + Number(inv.grandTotal || 0),
    0
  );
  const totalPaid = invoices.reduce(
    (sum, inv) => sum + Number(inv.paidAmount || 0),
    0
  );
  const totalBalanceDue = Math.max(0, totalInvoiced - totalPaid);
  const overallCollectionRate =
    totalInvoiced > 0 ? Math.round((totalPaid / totalInvoiced) * 100) : 0;

  // Resolve currently active invoice for single-invoice view
  const activeInvoice =
    invoices.find((inv) => inv.id === selectedInvoiceId) || invoices[0] || null;

  const invoiceGrandTotal = activeInvoice ? Number(activeInvoice.grandTotal || 0) : 0;
  const invoicePaidAmount = activeInvoice ? Number(activeInvoice.paidAmount || 0) : 0;
  const invoiceBalanceDue = activeInvoice
    ? Math.max(0, Number(activeInvoice.balanceDue ?? invoiceGrandTotal - invoicePaidAmount))
    : 0;
  const invoicePayments = activeInvoice?.payments || [];
  const isInvoiceFullyPaid =
    activeInvoice?.status === InvoiceStatus.PAID || invoiceBalanceDue <= 0;

  // Open modal with pre-filled default
  const handleOpenRecordPayment = (targetInvoiceId?: string) => {
    const inv = targetInvoiceId
      ? invoices.find((i) => i.id === targetInvoiceId) || activeInvoice
      : activeInvoice;

    if (!inv) return;
    setSelectedInvoiceId(inv.id);
    const balance = Math.max(
      0,
      Number(inv.balanceDue ?? Number(inv.grandTotal) - Number(inv.paidAmount || 0))
    );

    setFormError(null);
    setPaymentAmount(balance > 0 ? balance.toString() : '');
    setPaymentMethod(PaymentMethod.UPI);
    setTransactionRef('');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setPaymentNotes('');
    setIsRecordPaymentOpen(true);
  };

  // Submit payment handler
  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoice) return;

    const numAmount = Number(paymentAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      setFormError(t('financePanels.toastInvalidAmount'));
      return;
    }

    if (numAmount > invoiceBalanceDue) {
      setFormError(
        t('financePanels.toastExceedsBalance', {
          amount: formatMoney(invoiceBalanceDue),
        })
      );
      return;
    }

    setFormError(null);

    startPaymentTransition(async () => {
      try {
        const payload = {
          invoiceId: activeInvoice.id,
          amount: numAmount,
          paymentMethod,
          transactionRef: transactionRef.trim() || undefined,
          notes: paymentNotes.trim() || undefined,
          paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
        };

        const res = await recordPaymentAction(payload);
        if (res.success) {
          toast.success(t('bookings.toastPaymentRecorded'));
          setIsRecordPaymentOpen(false);
          router.refresh();
        } else {
          setFormError(res.error || t('bookings.toastPaymentFailed'));
          toast.error(res.error || t('bookings.toastPaymentFailed'));
        }
      } catch (err: any) {
        setFormError(err?.message || t('financePanels.toastUnexpectedError'));
        toast.error(err?.message || t('financePanels.toastUnexpectedError'));
      }
    });
  };

  // Status Badge Helper
  const renderInvoiceStatusBadge = (status: string) => {
    switch (status) {
      case 'PAID':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300">
            <CheckCircle2 className="w-3 h-3 mr-1" />
            {t('common.status.paid')}
          </Badge>
        );
      case 'PARTIALLY_PAID':
      case 'PARTIAL':
        return (
          <Badge className="bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300">
            <Clock className="w-3 h-3 mr-1" />
            {t('invoices.statusPartiallyPaid')}
          </Badge>
        );
      case 'UNPAID':
      case 'SENT':
        return (
          <Badge className="bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950 dark:text-rose-300">
            <AlertCircle className="w-3 h-3 mr-1" />
            {t('common.status.unpaid')}
          </Badge>
        );
      case 'DRAFT':
        return (
          <Badge variant="outline" className="text-gray-600">
            {t('common.status.draft')}
          </Badge>
        );
      case 'CANCELLED':
        return (
          <Badge variant="outline" className="text-red-500 border-red-200">
            {t('common.status.cancelled')}
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  // Payment Method Badge Helper
  const renderPaymentMethodBadge = (method: string) => {
    switch (method) {
      case 'UPI':
        return (
          <Badge
            variant="secondary"
            className="bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border-purple-200 font-mono text-[11px]"
          >
            UPI
          </Badge>
        );
      case 'BANK_TRANSFER':
        return (
          <Badge
            variant="secondary"
            className="bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-200 font-mono text-[11px]"
          >
            {t('financePanels.methodBankShort')}
          </Badge>
        );
      case 'CARD':
        return (
          <Badge
            variant="secondary"
            className="bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 border-indigo-200 font-mono text-[11px]"
          >
            {t('bookings.paymentMethods.card')}
          </Badge>
        );
      case 'CASH':
        return (
          <Badge
            variant="secondary"
            className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200 font-mono text-[11px]"
          >
            {t('bookings.paymentMethods.cash')}
          </Badge>
        );
      case 'CHEQUE':
        return (
          <Badge
            variant="secondary"
            className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-200 font-mono text-[11px]"
          >
            {t('bookings.paymentMethods.cheque')}
          </Badge>
        );
      default:
        return <Badge variant="outline">{method}</Badge>;
    }
  };

  // EMPTY STATE
  if (invoices.length === 0) {
    return (
      <Card className="border-dashed shadow-xs">
        <CardContent className="py-14 px-6 text-center space-y-4 max-w-lg mx-auto">
          <div className="mx-auto w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center text-primary">
            <Receipt className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-semibold text-lg text-foreground">
              {t('financePanels.customerEmptyTitle')}
            </h3>
            <p className="text-sm text-muted-foreground">
              {t('financePanels.customerEmptyDesc')}
            </p>
          </div>
          <p className="text-xs text-muted-foreground bg-muted/50 p-3.5 rounded-lg border text-left leading-relaxed">
            {t('financePanels.customerEmptyHint')}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Lifetime Financial Summary (Customer Level) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
              <span>{t('financePanels.lifetimeInvoiced')}</span>
              <FileText className="w-4 h-4 text-muted-foreground" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className="text-2xl font-bold text-foreground font-mono"
              suppressHydrationWarning
            >
              {formatMoney(totalInvoiced)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {invoices.length === 1
                ? t('financePanels.acrossInvoicesSingle')
                : t('financePanels.acrossInvoicesPlural', { count: invoices.length })}
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
              <span>{t('invoices.kpiCollections')}</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono"
              suppressHydrationWarning
            >
              {formatMoney(totalPaid)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {t('invoices.collectionRateSub', { pct: overallCollectionRate })}
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
              <span>{t('financePanels.outstandingBalance')}</span>
              <AlertCircle
                className={`w-4 h-4 ${
                  totalBalanceDue > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold font-mono ${
                totalBalanceDue > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
              suppressHydrationWarning
            >
              {formatMoney(totalBalanceDue)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {totalBalanceDue <= 0 ? t('financePanels.allAccountsCleared') : t('financePanels.totalReceivablesPending')}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Invoice Switcher if > 1 */}
      {invoices.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            {t('financePanels.selectInvoiceColon')}
          </span>
          {invoices.map((inv) => (
            <button
              key={inv.id}
              type="button"
              onClick={() => setSelectedInvoiceId(inv.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 border transition-all cursor-pointer ${
                inv.id === activeInvoice?.id
                  ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                  : 'bg-card text-muted-foreground border-border hover:bg-muted'
              }`}
            >
              <span className="font-mono">{inv.invoiceNumber}</span>
              <span className="text-[10px] opacity-80" suppressHydrationWarning>
                ({formatMoney(Number(inv.grandTotal))})
              </span>
              {renderInvoiceStatusBadge(inv.status)}
            </button>
          ))}
        </div>
      )}

      {/* Active Invoice Details Bar */}
      {activeInvoice && (
        <div className="bg-card p-5 rounded-xl border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold font-mono tracking-tight flex items-center gap-2 text-foreground">
                <Receipt className="w-5 h-5 text-primary" />
                {activeInvoice.invoiceNumber}
              </h2>
              {renderInvoiceStatusBadge(activeInvoice.status)}
            </div>
            <div
              className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
              suppressHydrationWarning
            >
              <span>
                {t('financePanels.issuedPrefix')}{' '}
                <strong className="text-foreground font-medium">
                  {activeInvoice.issueDate
                    ? format(new Date(activeInvoice.issueDate), 'PP')
                    : 'N/A'}
                </strong>
              </span>
              <span>•</span>
              <span>
                {t('financePanels.duePrefix')}{' '}
                <strong className="text-foreground font-medium">
                  {activeInvoice.dueDate
                    ? format(new Date(activeInvoice.dueDate), 'PP')
                    : t('financePanels.uponReceipt')}
                </strong>
              </span>
              {activeInvoice.quotation && (
                <>
                  <span>•</span>
                  <span>
                    {t('financePanels.quoteColon')}{' '}
                    <Link
                      href={`/sales/quotations/${activeInvoice.quotation.id}`}
                      className="font-mono font-semibold text-primary hover:underline"
                    >
                      {resolveQuotationCode(activeInvoice.quotation) ||
                        activeInvoice.quotation.id?.slice(0, 8)}
                    </Link>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {activeInvoice.status !== 'CANCELLED' && (
              <Button
                variant="outline"
                onClick={() => {
                  setCreditNoteTargetInvoice(activeInvoice);
                  setIsCreditNoteModalOpen(true);
                }}
                className="gap-2 font-semibold border-rose-500/30 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/20"
              >
                <RotateCcw className="w-4 h-4" />
                {t('financePanels.issueCreditNoteCancel')}
              </Button>
            )}
            <Button
              onClick={() => handleOpenRecordPayment(activeInvoice.id)}
              disabled={isInvoiceFullyPaid || activeInvoice.status === 'CANCELLED'}
              className="gap-2 font-semibold shadow-xs"
            >
              <CreditCard className="w-4 h-4" />
              {activeInvoice.status === 'CANCELLED'
                ? t('financePanels.invoiceCancelled')
                : isInvoiceFullyPaid
                ? t('financePanels.invoiceSettled')
                : t('bookings.recordPayment')}
            </Button>
          </div>
        </div>
      )}

      {/* Active Invoice Collection Progress */}
      {activeInvoice && (
        <div className="bg-card p-4 rounded-xl border shadow-xs space-y-2">
          <div className="flex justify-between items-center text-xs font-medium">
            <span className="text-muted-foreground">
              {t('financePanels.invoiceCollectionPrefix', { number: activeInvoice.invoiceNumber })}
            </span>
            <span className="font-mono font-semibold" suppressHydrationWarning>
              {t('financePanels.paidOfTotalPct', {
                paid: formatMoney(invoicePaidAmount),
                total: formatMoney(invoiceGrandTotal),
                pct: invoiceGrandTotal > 0 ? Math.round((invoicePaidAmount / invoiceGrandTotal) * 100) : 0,
              })}
            </span>
          </div>
          <div className="w-full h-2.5 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-500 ease-out"
              style={{
                width: `${
                  invoiceGrandTotal > 0
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          Math.round((invoicePaidAmount / invoiceGrandTotal) * 100)
                        )
                      )
                    : 0
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Invoice Line Items & Complete Financial Breakdown */}
      {activeInvoice && (() => {
        const linkedPricingMode = normalizePricingMode(
          activeInvoice.quotation?.pricingMode ||
            activeInvoice.quotation?.quotationRevisions?.[0]?.pricingMode
        );
        const isLumpSumInvoice = linkedPricingMode === 'LUMP_SUM';
        const invSubtotal = Number(activeInvoice.subtotal || 0);
        const invDiscount = Number(activeInvoice.discountAmount || 0);
        const invCgst = Number(activeInvoice.cgstAmount || 0);
        const invSgst = Number(activeInvoice.sgstAmount || 0);
        const invIgst = Number(activeInvoice.igstAmount || 0);
        const invTax = Number(activeInvoice.taxAmount || 0) || (invCgst + invSgst + invIgst);
        const invRoundOff = Number(activeInvoice.roundOff || 0);
        const invGrandTotal = Number(activeInvoice.grandTotal || 0);
        const invPaid = Number(activeInvoice.paidAmount || 0);
        const invBalance = Number(activeInvoice.balanceDue || 0);
        const invAnomaly = detectDocumentFinancialAnomaly({
          pricingMode: linkedPricingMode,
          lumpSumAmount:
            activeInvoice.quotation?.lumpSumAmount ??
            activeInvoice.quotation?.quotationRevisions?.[0]?.lumpSumAmount,
          subtotal: invSubtotal,
          discountAmount: invDiscount,
          taxAmount: invTax,
          roundOff: invRoundOff,
          grandTotal: invGrandTotal,
          items: activeInvoice.items || [],
        });

        return (
          <Card className="shadow-xs">
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                {t('financePanels.invoiceLineItemsTitle', { number: activeInvoice.invoiceNumber })}
              </CardTitle>
              {isLumpSumInvoice && (
                <Badge variant="secondary" className="text-[11px] bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300">
                  {t('financePanels.lumpSumPackageBadge')}
                </Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {invAnomaly.hasAnomaly && (
                <div className="rounded-lg border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="font-semibold">{t('invoices.anomalyNoticeTitle')}</p>
                    <p className="mt-0.5 opacity-90">{invAnomaly.reason}</p>
                  </div>
                </div>
              )}

              {activeInvoice.items && activeInvoice.items.length > 0 && (
                <div className="rounded-lg border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        <TableHead className="text-xs font-semibold">{t('financePanels.colItem')}</TableHead>
                        <TableHead className="text-xs font-semibold">{t('quotations.colQty')}</TableHead>
                        <TableHead className="text-xs font-semibold text-right">{t('quotations.colUnitPrice')}</TableHead>
                        <TableHead className="text-xs font-semibold text-right">{t('quotations.colTax')}</TableHead>
                        <TableHead className="text-xs font-semibold text-right">{t('financePanels.colTotal')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activeInvoice.items.map((item: any) => (
                        <TableRow key={item.id} className="hover:bg-muted/30">
                          <TableCell className="text-xs font-medium">
                            <div>{item.name}</div>
                            {item.description && (
                              <div className="text-[11px] text-muted-foreground">{item.description}</div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs font-mono">{item.quantity}</TableCell>
                          <TableCell className="text-xs text-right font-mono" suppressHydrationWarning>
                            {isLumpSumInvoice ? (
                              <Badge variant="outline" className="text-[10px] font-normal text-muted-foreground">{t('quotations.included')}</Badge>
                            ) : formatMoney(Number(item.unitPrice))}
                          </TableCell>
                          <TableCell className="text-xs text-right font-mono text-muted-foreground" suppressHydrationWarning>
                            {isLumpSumInvoice ? (
                              <span>{t('quotations.included')}</span>
                            ) : `+${formatMoney(Number(item.taxAmount || 0))}`}
                          </TableCell>
                          <TableCell className="text-xs text-right font-mono font-semibold" suppressHydrationWarning>
                            {isLumpSumInvoice ? (
                              <Badge variant="secondary" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300">{t('quotations.included')}</Badge>
                            ) : formatMoney(Number(item.totalPrice))}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {/* Invoice Financial Summary Footer */}
              <div className="ml-auto w-full max-w-sm rounded-lg border bg-muted/20 p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between text-muted-foreground">
                  <span>{isLumpSumInvoice ? t('quotations.packageAmountLumpSum') : t('quotations.subtotalLabel')}</span>
                  <span className="font-mono font-medium text-foreground" suppressHydrationWarning>
                    {formatMoney(invSubtotal)}
                  </span>
                </div>
                {invDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>{t('quotations.overallDiscount')}</span>
                    <span className="font-mono font-medium" suppressHydrationWarning>
                      -{formatMoney(invDiscount)}
                    </span>
                  </div>
                )}
                {invCgst > 0 && invSgst > 0 ? (
                  <>
                    <div className="flex justify-between text-muted-foreground">
                      <span>CGST</span>
                      <span className="font-mono" suppressHydrationWarning>+{formatMoney(invCgst)}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>SGST</span>
                      <span className="font-mono" suppressHydrationWarning>+{formatMoney(invSgst)}</span>
                    </div>
                  </>
                ) : invIgst > 0 ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>IGST</span>
                    <span className="font-mono" suppressHydrationWarning>+{formatMoney(invIgst)}</span>
                  </div>
                ) : invTax > 0 ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t('financePanels.gstTaxLabel')}</span>
                    <span className="font-mono" suppressHydrationWarning>+{formatMoney(invTax)}</span>
                  </div>
                ) : null}
                {invRoundOff !== 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t('quotations.roundOffLabel')}</span>
                    <span className="font-mono" suppressHydrationWarning>
                      {invRoundOff > 0 ? `+${formatMoney(invRoundOff)}` : formatMoney(invRoundOff)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm border-t pt-1.5">
                  <span>{t('quotations.grandTotal')}</span>
                  <span className="font-mono text-foreground" suppressHydrationWarning>
                    {formatMoney(invGrandTotal)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>{t('financePanels.paidLabel')}</span>
                  <span className="font-mono font-semibold" suppressHydrationWarning>
                    {formatMoney(invPaid)}
                  </span>
                </div>
                <div className="flex justify-between font-bold border-t pt-1.5">
                  <span>{t('financePanels.balanceDueLabel')}</span>
                  <span
                    className={`font-mono ${invBalance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}
                    suppressHydrationWarning
                  >
                    {formatMoney(invBalance)}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Payment Receipts History Table */}
      <Card className="shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" />
              {t('financePanels.paymentHistoryTitle')}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              {t('financePanels.customerHistoryDesc')}
            </CardDescription>
          </div>
          {activeInvoice && !isInvoiceFullyPaid && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleOpenRecordPayment(activeInvoice.id)}
              className="gap-1 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('financePanels.recordReceiptBtn')}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(activeInvoice ? invoicePayments : allPayments).length === 0 ? (
            <div className="py-10 text-center space-y-2 text-muted-foreground">
              <Receipt className="w-8 h-8 mx-auto opacity-40" />
              <p className="text-sm font-medium">{t('financePanels.noPaymentsTitle')}</p>
              <p className="text-xs max-w-sm mx-auto">
                {t('financePanels.customerNoPaymentsDesc')}
              </p>
            </div>
          ) : (
            <div className="rounded-lg border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="font-semibold text-xs">{t('financePanels.colReceiptNo')}</TableHead>
                    <TableHead className="font-semibold text-xs">{t('financePanels.colDate')}</TableHead>
                    <TableHead className="font-semibold text-xs">{t('financePanels.colMethod')}</TableHead>
                    <TableHead className="font-semibold text-xs">{t('financePanels.colReference')}</TableHead>
                    <TableHead className="font-semibold text-xs">{t('financePanels.colStatus')}</TableHead>
                    <TableHead className="font-semibold text-xs text-right">
                      {t('financePanels.colAmount')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(activeInvoice ? invoicePayments : allPayments).map((p: any) => (
                    <TableRow key={p.id} className="hover:bg-muted/30">
                      <TableCell className="font-mono text-xs font-semibold text-primary">
                        {p.receiptNumber}
                      </TableCell>
                      <TableCell
                        className="text-xs text-muted-foreground"
                        suppressHydrationWarning
                      >
                        {p.paymentDate
                          ? format(new Date(p.paymentDate), 'dd MMM yyyy, p')
                          : '—'}
                      </TableCell>
                      <TableCell>{renderPaymentMethodBadge(p.paymentMethod)}</TableCell>
                      <TableCell className="text-xs font-mono text-muted-foreground max-w-[180px] truncate">
                        {p.transactionRef || p.notes || '—'}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={p.status === 'SUCCESS' ? 'default' : 'outline'}
                          className="text-[10px] uppercase font-semibold"
                        >
                          {p.status}
                        </Badge>
                      </TableCell>
                      <TableCell
                        className="text-right font-mono font-bold text-emerald-600 dark:text-emerald-400"
                        suppressHydrationWarning
                      >
                        +{formatMoney(Number(p.amount))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Credit Notes & Statutory Reversals Section */}
      <Card className="shadow-xs border-rose-200/60 dark:border-rose-950">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
              <RotateCcw className="w-4 h-4 text-rose-600" />
              {t('financePanels.cnSectionTitle')}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              {t('financePanels.cnSectionDesc')}
            </CardDescription>
          </div>
          {activeInvoice && activeInvoice.status !== 'CANCELLED' && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCreditNoteTargetInvoice(activeInvoice);
                setIsCreditNoteModalOpen(true);
              }}
              className="gap-1.5 text-xs border-rose-500/30 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t('financePanels.issueCreditNoteBtn')}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {allCustomerCreditNotes.length === 0 ? (
            <div className="py-8 text-center space-y-1.5 text-muted-foreground">
              <RotateCcw className="w-7 h-7 mx-auto opacity-30" />
              <p className="text-xs font-medium">{t('financePanels.noCnTitle')}</p>
              <p className="text-[11px] max-w-sm mx-auto">
                {t('financePanels.noCnDesc')}
              </p>
            </div>
          ) : (
            <div className="rounded-lg border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="font-semibold text-xs">{t('financePanels.colCnNumber')}</TableHead>
                    <TableHead className="font-semibold text-xs">{t('financePanels.colDate')}</TableHead>
                    <TableHead className="font-semibold text-xs">{t('financePanels.colInvoiceRef')}</TableHead>
                    <TableHead className="font-semibold text-xs">{t('financePanels.colReason')}</TableHead>
                    <TableHead className="font-semibold text-xs">{t('financePanels.colStatus')}</TableHead>
                    <TableHead className="font-semibold text-xs text-right">{t('financePanels.colTaxReversed')}</TableHead>
                    <TableHead className="font-semibold text-xs text-right">{t('financePanels.colRefundDisbursed')}</TableHead>
                    <TableHead className="font-semibold text-xs text-right">{t('financePanels.colTotalCredited')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {allCustomerCreditNotes.map((cn: any) => {
                    const taxSum =
                      Number(cn.cgstAmount || 0) +
                      Number(cn.sgstAmount || 0) +
                      Number(cn.igstAmount || 0);
                    const refund = Number(cn.refundAmount || 0);
                    const reasonKey = CREDIT_NOTE_REASON_KEYS[cn.reason];
                    return (
                      <TableRow key={cn.id} className="hover:bg-muted/30">
                        <TableCell className="font-mono text-xs font-bold text-rose-600 dark:text-rose-400">
                          {cn.creditNoteNumber}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground" suppressHydrationWarning>
                          {cn.issueDate ? format(new Date(cn.issueDate), 'dd MMM yyyy') : '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {cn.invoice?.invoiceNumber || '—'}
                        </TableCell>
                        <TableCell className="text-xs text-foreground font-medium">
                          {reasonKey ? t(reasonKey) : cn.reason}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={cn.status === 'REFUNDED' ? 'secondary' : 'outline'}
                            className="text-[10px] uppercase font-semibold"
                          >
                            {cn.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-muted-foreground" suppressHydrationWarning>
                          {taxSum > 0 ? `-${formatMoney(taxSum)}` : '₹0.00'}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-amber-600 dark:text-amber-400" suppressHydrationWarning>
                          {refund > 0 ? formatMoney(refund) : '—'}
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-rose-600 dark:text-rose-400" suppressHydrationWarning>
                          -{formatMoney(Number(cn.grandTotal))}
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

      {/* Record Payment Dialog */}
      <Dialog open={isRecordPaymentOpen} onOpenChange={setIsRecordPaymentOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-primary" />
              {t('bookings.recordPayment')}
            </DialogTitle>
            <DialogDescription>
              {t('financePanels.recordPaymentModalDescPrefix')}{' '}
              <strong className="font-mono text-foreground">
                {activeInvoice?.invoiceNumber}
              </strong>
              .
            </DialogDescription>
          </DialogHeader>

          {/* Invoice Summary Header in Modal */}
          {activeInvoice && (
            <div className="bg-muted/60 p-3.5 rounded-lg border grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-muted-foreground block">{t('financePanels.invoiceTotalLabel')}</span>
                <span
                  className="font-bold text-sm font-mono text-foreground"
                  suppressHydrationWarning
                >
                  {formatMoney(invoiceGrandTotal)}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">{t('financePanels.remainingBalanceLabel')}</span>
                <span
                  className="font-bold text-sm font-mono text-rose-600 dark:text-rose-400"
                  suppressHydrationWarning
                >
                  {formatMoney(invoiceBalanceDue)}
                </span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmitPayment} className="space-y-4 pt-1">
            {formError && (
              <div className="p-3 bg-destructive/10 text-destructive text-xs rounded-lg flex items-center gap-2 border border-destructive/20">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Amount */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <Label htmlFor="custPaymentAmount">{t('financePanels.amountRequiredLabel')}</Label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPaymentAmount(invoiceBalanceDue.toString())}
                    className="text-[10px] px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold hover:bg-primary/20 transition-colors cursor-pointer"
                  >
                    {t('financePanels.fullBalanceBtn', { amount: formatMoney(invoiceBalanceDue) })}
                  </button>
                  {invoiceBalanceDue > 1000 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPaymentAmount(Math.round(invoiceBalanceDue * 0.5).toString())
                      }
                      className="text-[10px] px-2 py-0.5 rounded bg-muted text-muted-foreground font-semibold hover:bg-muted/80 transition-colors cursor-pointer"
                    >
                      50%
                    </button>
                  )}
                </div>
              </div>
              <Input
                id="custPaymentAmount"
                type="number"
                min="1"
                max={invoiceBalanceDue}
                step="0.01"
                placeholder={t('financePanels.enterAmountPlaceholder', { max: invoiceBalanceDue })}
                value={paymentAmount}
                onChange={(e) => {
                  setPaymentAmount(e.target.value);
                  setFormError(null);
                }}
                required
                className="font-mono text-base font-semibold"
              />
              <p className="text-[11px] text-muted-foreground">
                {t('financePanels.maxPayableInvoiceHint', { amount: formatMoney(invoiceBalanceDue) })}
              </p>
            </div>

            {/* Payment Method */}
            <div className="space-y-2">
              <Label htmlFor="custPaymentMethod">{t('financePanels.paymentMethodRequired')}</Label>
              <Select
                value={paymentMethod}
                onValueChange={(val) => setPaymentMethod(val as PaymentMethod)}
              >
                <SelectTrigger id="custPaymentMethod" className="w-full">
                  <SelectValue placeholder={t('financePanels.selectMethodPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="UPI">
                    {t('financePanels.methodUpiLong')}
                  </SelectItem>
                  <SelectItem value="BANK_TRANSFER">
                    {t('financePanels.methodBankLong')}
                  </SelectItem>
                  <SelectItem value="CARD">{t('financePanels.methodCardLong')}</SelectItem>
                  <SelectItem value="CASH">{t('financePanels.methodCash')}</SelectItem>
                  <SelectItem value="CHEQUE">{t('financePanels.methodChequeLong')}</SelectItem>
                  <SelectItem value="OTHER">{t('financePanels.methodOther')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Transaction Reference */}
            <div className="space-y-2">
              <Label htmlFor="custTransactionRef">{t('invoices.txnRefUtr')}</Label>
              <Input
                id="custTransactionRef"
                type="text"
                placeholder={t('financePanels.txnRefPlaceholder')}
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
              />
            </div>

            {/* Payment Date */}
            <div className="space-y-2">
              <Label htmlFor="custPaymentDate">{t('bookings.paymentDate')}</Label>
              <Input
                id="custPaymentDate"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="font-mono"
              />
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <Label htmlFor="custPaymentNotes">{t('financePanels.notesRemarksLabel')}</Label>
              <Input
                id="custPaymentNotes"
                type="text"
                placeholder={t('financePanels.notesPlaceholderCustomer')}
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsRecordPaymentOpen(false)}
                disabled={isSubmittingPayment}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={
                  isSubmittingPayment ||
                  !paymentAmount ||
                  Number(paymentAmount) <= 0 ||
                  Number(paymentAmount) > invoiceBalanceDue
                }
                className="gap-2"
              >
                {isSubmittingPayment ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t('financePanels.recordingPayment')}
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    {t('financePanels.confirmPaymentBtn')}
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Statutory Credit Note & Reversal Modal */}
      <CreditNoteModal
        isOpen={isCreditNoteModalOpen}
        onClose={() => {
          setIsCreditNoteModalOpen(false);
          setCreditNoteTargetInvoice(null);
        }}
        invoice={creditNoteTargetInvoice}
        onSuccess={() => {
          router.refresh();
        }}
      />
    </div>
  );
}

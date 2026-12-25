'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import {
  Receipt,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Clock,
  Plus,
  Calendar,
  Sparkles,
  Loader2,
  FileText,
  DollarSign,
  ArrowUpRight,
  ShieldCheck,
  Check,
} from 'lucide-react';
import { PaymentMethod, InvoiceStatus } from '@prisma/client';
import { formatMoney } from '@/lib/currency';
import {
  recordPaymentAction,
  generateInvoiceFromQuotationAction,
} from '@/actions/finance.actions';
import { useTranslation } from '@/providers/i18n-context';
import { toast } from 'sonner';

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

export interface LeadFinancePanelProps {
  leadId: string;
  invoices?: any[];
  quotations?: any[];
  customerName?: string;
  onNavigateToQuotations?: () => void;
}

export function LeadFinancePanel({
  leadId,
  invoices = [],
  quotations = [],
  customerName,
  onNavigateToQuotations,
}: LeadFinancePanelProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const [isSubmittingPayment, startPaymentTransition] = useTransition();
  const [isGeneratingInvoice, startGenerateTransition] = useTransition();

  // Active invoice selection (defaults to latest/first invoice)
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(
    invoices[0]?.id || null
  );

  // Dialog State
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.UPI);
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [paymentNotes, setPaymentNotes] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Resolve active invoice
  const activeInvoice =
    invoices.find((inv) => inv.id === selectedInvoiceId) || invoices[0] || null;

  // Invoice calculations
  const grandTotal = activeInvoice ? Number(activeInvoice.grandTotal || 0) : 0;
  const paidAmount = activeInvoice ? Number(activeInvoice.paidAmount || 0) : 0;
  const balanceDue = activeInvoice
    ? Math.max(0, Number(activeInvoice.balanceDue ?? grandTotal - paidAmount))
    : 0;
  const collectionPercentage =
    grandTotal > 0
      ? Math.min(100, Math.max(0, Math.round((paidAmount / grandTotal) * 100)))
      : 0;

  const payments = activeInvoice?.payments || [];
  const isFullyPaid =
    activeInvoice?.status === InvoiceStatus.PAID || balanceDue <= 0;

  // Open modal with pre-filled default
  const handleOpenRecordPayment = () => {
    setFormError(null);
    setPaymentAmount(balanceDue > 0 ? balanceDue.toString() : '');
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

    if (numAmount > balanceDue) {
      setFormError(
        t('financePanels.toastExceedsBalance', { amount: formatMoney(balanceDue) })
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

  // Generate invoice from approved quotation
  const handleGenerateInvoice = (quotationId: string) => {
    startGenerateTransition(async () => {
      try {
        const res = await generateInvoiceFromQuotationAction(quotationId);
        if (res.success) {
          toast.success(t('financePanels.toastInvoiceGenerated'));
          router.refresh();
        } else {
          toast.error(res.error || t('financePanels.toastInvoiceGenerateFailed'));
        }
      } catch (err: any) {
        toast.error(err?.message || t('financePanels.toastInvoiceGenerateFailed'));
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
            {t('financePanels.paidInFull')}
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
  if (!activeInvoice) {
    const approvedQuotation = quotations?.find(
      (q: any) => q.status === 'ACCEPTED' || q.status === 'APPROVED'
    );

    return (
      <Card className="border-dashed shadow-xs">
        <CardContent className="py-14 px-6 text-center space-y-4 max-w-lg mx-auto">
          <div className="mx-auto w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center text-primary">
            <Receipt className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-semibold text-lg text-foreground">
              {t('financePanels.leadEmptyTitle')}
            </h3>
            <p className="text-sm text-muted-foreground">
              {t('financePanels.leadEmptyDesc')}
            </p>
          </div>
          <p className="text-xs text-muted-foreground bg-muted/50 p-3.5 rounded-lg border text-left leading-relaxed">
            {t('financePanels.leadEmptyHint')}
          </p>
          {approvedQuotation && (
            <div className="pt-2">
              <Button
                onClick={() => handleGenerateInvoice(approvedQuotation.id)}
                disabled={isGeneratingInvoice}
                className="gap-2 shadow-xs"
              >
                {isGeneratingInvoice ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                {t('financePanels.generateInvoiceBtn', {
                  amount: formatMoney(approvedQuotation.totalAmount),
                })}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Multiple Invoices Switcher */}
      {invoices.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            {t('financePanels.invoicesCountColon', { count: invoices.length })}
          </span>
          {invoices.map((inv) => (
            <button
              key={inv.id}
              type="button"
              onClick={() => setSelectedInvoiceId(inv.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 border transition-all cursor-pointer ${
                inv.id === activeInvoice.id
                  ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                  : 'bg-card text-muted-foreground border-border hover:bg-muted'
              }`}
            >
              <span className="font-mono">{inv.invoiceNumber}</span>
              <span className="text-[10px] opacity-80" suppressHydrationWarning>
                ({formatMoney(Number(inv.grandTotal))})
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Invoice Overview Bar */}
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
                  {t('financePanels.quoteRefColon')}{' '}
                  <strong className="font-mono text-foreground">
                    {activeInvoice.quotation.quotationCode ||
                      activeInvoice.quotation.id?.slice(0, 8)}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            onClick={handleOpenRecordPayment}
            disabled={isFullyPaid}
            className="gap-2 font-semibold shadow-xs"
          >
            <CreditCard className="w-4 h-4" />
            {isFullyPaid ? t('financePanels.invoiceSettled') : t('bookings.recordPayment')}
          </Button>
        </div>
      </div>

      {/* 3 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Grand Total */}
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
              <span>{t('quotations.grandTotal')}</span>
              <FileText className="w-4 h-4 text-muted-foreground" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className="text-2xl font-bold text-foreground font-mono"
              suppressHydrationWarning
            >
              {formatMoney(grandTotal)}
            </div>
            <p className="text-xs text-muted-foreground mt-1" suppressHydrationWarning>
              {t('financePanels.subtotalColon', { amount: formatMoney(Number(activeInvoice.subtotal || 0)) })}
              {Number(activeInvoice.taxAmount) > 0
                ? ` | ${t('financePanels.taxPipeSuffix', { amount: formatMoney(Number(activeInvoice.taxAmount)) })}`
                : ''}
            </p>
          </CardContent>
        </Card>

        {/* Paid Amount */}
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
              <span>{t('financePanels.paidAmountTitle')}</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono"
              suppressHydrationWarning
            >
              {formatMoney(paidAmount)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {payments.length === 1
                ? t('financePanels.collectedAcrossSingle', { pct: collectionPercentage })
                : t('financePanels.collectedAcrossPlural', { pct: collectionPercentage, count: payments.length })}
            </p>
          </CardContent>
        </Card>

        {/* Balance Due */}
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
              <span>{t('financePanels.balanceDueTitle')}</span>
              <AlertCircle
                className={`w-4 h-4 ${
                  balanceDue > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold font-mono ${
                balanceDue > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
              suppressHydrationWarning
            >
              {formatMoney(balanceDue)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {balanceDue <= 0
                ? t('financePanels.allDuesCleared')
                : t('financePanels.remainingBalanceReceivable')}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Collection Progress Bar */}
      <div className="bg-card p-4 rounded-xl border shadow-xs space-y-2">
        <div className="flex justify-between items-center text-xs font-medium">
          <span className="text-muted-foreground">{t('financePanels.collectionStatus')}</span>
          <span className="font-mono font-semibold" suppressHydrationWarning>
            {t('financePanels.paidOfTotalPct', {
              paid: formatMoney(paidAmount),
              total: formatMoney(grandTotal),
              pct: collectionPercentage,
            })}
          </span>
        </div>
        <div className="w-full h-2.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-500 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${collectionPercentage}%` }}
          />
        </div>
      </div>

      {/* Payment Receipts History Table */}
      <Card className="shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" />
              {t('financePanels.paymentHistoryTitle')}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              {t('financePanels.leadHistoryDesc')}
            </CardDescription>
          </div>
          {!isFullyPaid && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleOpenRecordPayment}
              className="gap-1 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('financePanels.addPaymentBtn')}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-muted-foreground">
              <Receipt className="w-8 h-8 mx-auto opacity-40" />
              <p className="text-sm font-medium">{t('financePanels.noPaymentsTitle')}</p>
              <p className="text-xs max-w-sm mx-auto">
                {t('financePanels.leadNoPaymentsDesc')}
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
                  {payments.map((p: any) => (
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
                {activeInvoice.invoiceNumber}
              </strong>
              .
            </DialogDescription>
          </DialogHeader>

          {/* Invoice Summary Header in Modal */}
          <div className="bg-muted/60 p-3.5 rounded-lg border grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-muted-foreground block">{t('financePanels.invoiceTotalLabel')}</span>
              <span
                className="font-bold text-sm font-mono text-foreground"
                suppressHydrationWarning
              >
                {formatMoney(grandTotal)}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground block">{t('financePanels.remainingBalanceLabel')}</span>
              <span
                className="font-bold text-sm font-mono text-rose-600 dark:text-rose-400"
                suppressHydrationWarning
              >
                {formatMoney(balanceDue)}
              </span>
            </div>
          </div>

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
                <Label htmlFor="paymentAmount">{t('financePanels.amountRequiredLabel')}</Label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPaymentAmount(balanceDue.toString())}
                    className="text-[10px] px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold hover:bg-primary/20 transition-colors cursor-pointer"
                  >
                    {t('financePanels.fullBalanceBtn', { amount: formatMoney(balanceDue) })}
                  </button>
                  {balanceDue > 1000 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPaymentAmount(Math.round(balanceDue * 0.5).toString())
                      }
                      className="text-[10px] px-2 py-0.5 rounded bg-muted text-muted-foreground font-semibold hover:bg-muted/80 transition-colors cursor-pointer"
                    >
                      50%
                    </button>
                  )}
                </div>
              </div>
              <Input
                id="paymentAmount"
                type="number"
                min="1"
                max={balanceDue}
                step="0.01"
                placeholder={t('financePanels.enterAmountPlaceholder', { max: balanceDue })}
                value={paymentAmount}
                onChange={(e) => {
                  setPaymentAmount(e.target.value);
                  setFormError(null);
                }}
                required
                className="font-mono text-base font-semibold"
              />
              <p className="text-[11px] text-muted-foreground">
                {t('financePanels.maxPayableHint', { amount: formatMoney(balanceDue) })}
              </p>
            </div>

            {/* Payment Method */}
            <div className="space-y-2">
              <Label htmlFor="paymentMethod">{t('financePanels.paymentMethodRequired')}</Label>
              <Select
                value={paymentMethod}
                onValueChange={(val) => setPaymentMethod(val as PaymentMethod)}
              >
                <SelectTrigger id="paymentMethod" className="w-full">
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
              <Label htmlFor="transactionRef">{t('invoices.txnRefUtr')}</Label>
              <Input
                id="transactionRef"
                type="text"
                placeholder={t('financePanels.txnRefPlaceholder')}
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
              />
            </div>

            {/* Payment Date */}
            <div className="space-y-2">
              <Label htmlFor="paymentDate">{t('bookings.paymentDate')}</Label>
              <Input
                id="paymentDate"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="font-mono"
              />
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <Label htmlFor="paymentNotes">{t('financePanels.notesRemarksLabel')}</Label>
              <Input
                id="paymentNotes"
                type="text"
                placeholder={t('financePanels.notesPlaceholderLead')}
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
                  Number(paymentAmount) > balanceDue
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
    </div>
  );
}

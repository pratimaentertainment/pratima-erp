'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PaymentMethod } from '@prisma/client';
import { toast } from 'sonner';
import {
  CreditCard,
  IndianRupee,
  CheckCircle2,
  AlertCircle,
  Calendar,
  FileText,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  recordBookingPaymentAction,
  getBookingPaymentContextAction,
} from '@/actions/booking-payment.actions';
import { useTranslation } from '@/providers/i18n-context';

export interface RecordBookingPaymentModalProps {
  bookingId: string;
  bookingNumber?: string;
  clientName?: string;
  initialTotalAmount?: number;
  initialPaidAmount?: number;
  initialBalanceDue?: number;
  initialHasInvoice?: boolean;
  initialInvoiceNumber?: string | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function RecordBookingPaymentModal({
  bookingId,
  bookingNumber: propBookingNumber,
  clientName: propClientName,
  initialTotalAmount = 0,
  initialPaidAmount = 0,
  initialBalanceDue = 0,
  initialHasInvoice = true,
  initialInvoiceNumber = null,
  isOpen,
  onClose,
  onSuccess,
}: RecordBookingPaymentModalProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isLoadingContext, setIsLoadingContext] = React.useState(false);

  // Live Context State
  const [bookingNumber, setBookingNumber] = React.useState(propBookingNumber || '');
  const [clientName, setClientName] = React.useState(propClientName || 'Client');
  const [hasInvoice, setHasInvoice] = React.useState(initialHasInvoice);
  const [invoiceNumber, setInvoiceNumber] = React.useState<string | null>(initialInvoiceNumber);
  const [totalAmount, setTotalAmount] = React.useState(initialTotalAmount);
  const [paidAmount, setPaidAmount] = React.useState(initialPaidAmount);
  const [balanceDue, setBalanceDue] = React.useState(initialBalanceDue);

  // Form State
  const [amount, setAmount] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>(PaymentMethod.UPI);
  const [paymentDate, setPaymentDate] = React.useState(new Date().toISOString().split('T')[0]);
  const [transactionRef, setTransactionRef] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [totalAgreedIfNoInvoice, setTotalAgreedIfNoInvoice] = React.useState(
    initialTotalAmount > 0 ? initialTotalAmount.toString() : ''
  );

  // Fetch updated financial context on open
  React.useEffect(() => {
    if (!isOpen || !bookingId) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => {
        if (!cancelled) setIsLoadingContext(true);
        return getBookingPaymentContextAction(bookingId);
      })
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.data) {
          const d = res.data;
          setBookingNumber(d.bookingNumber);
          setClientName(d.clientName);
          setHasInvoice(d.hasInvoice);
          setInvoiceNumber(d.invoiceNumber);
          setTotalAmount(d.totalAmount);
          setPaidAmount(d.paidAmount);
          setBalanceDue(d.balanceDue);
          if (!d.hasInvoice && d.totalAmount > 0) {
            setTotalAgreedIfNoInvoice(d.totalAmount.toString());
          }
        }
      })
      .catch((err) => console.error('[PAYMENT_CONTEXT_ERROR]', err))
      .finally(() => {
        if (!cancelled) setIsLoadingContext(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, bookingId]);

  const handleQuickAmount = (val: number) => {
    setAmount(val.toString());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error(t('bookings.toastInvalidAmount'));
      return;
    }

    if (!hasInvoice) {
      const numAgreed = parseFloat(totalAgreedIfNoInvoice);
      if (isNaN(numAgreed) || numAgreed <= 0) {
        toast.error(t('bookings.toastNeedContractAmount'));
        return;
      }
      if (numAmount > numAgreed) {
        toast.error(t('bookings.toastExceedsContract'));
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const res = await recordBookingPaymentAction({
        bookingId,
        amount: numAmount,
        paymentMethod,
        paymentDate,
        transactionRef: transactionRef.trim() || undefined,
        notes: notes.trim() || undefined,
        totalAgreedAmountIfNoInvoice: !hasInvoice ? parseFloat(totalAgreedIfNoInvoice) : undefined,
      });

      if (res.success) {
        toast.success(res.message || t('bookings.toastPaymentRecorded'));
        setAmount('');
        setTransactionRef('');
        setNotes('');
        onClose();
        if (onSuccess) {
          onSuccess();
        }
        router.refresh();
      } else {
        toast.error(res.error || t('bookings.toastPaymentFailed'));
      }
    } catch (err: any) {
      toast.error(err.message || t('bookings.toastPaymentFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent className="sm:max-w-[520px] max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('bookings.recordPaymentTitle')}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {t('bookings.recordPaymentDesc', {
                  number: bookingNumber || 'Booking',
                  name: clientName,
                })}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {isLoadingContext ? (
          <div className="py-8 text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto" />
            <p className="text-xs text-muted-foreground">{t('bookings.fetchingFinancials')}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 pt-1">
            {/* Financial Summary Card */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">{t('bookings.billedBudget')}</span>
                <span className="font-bold text-foreground">
                  ₹{totalAmount.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">{t('bookings.previouslyPaid')}</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  ₹{paidAmount.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="border-t border-slate-200 dark:border-slate-800 pt-2 flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700 dark:text-slate-300">{t('bookings.remainingBalance')}</span>
                <span className="text-base text-indigo-600 dark:text-indigo-400">
                  ₹{Math.max(0, balanceDue).toLocaleString('en-IN')}
                </span>
              </div>

              {hasInvoice ? (
                <div className="pt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <FileText className="w-3.5 h-3.5 text-indigo-500" />
                  <span>
                    {t('bookings.linkedInvoice')}{' '}
                    <strong className="font-mono">{invoiceNumber || 'INV-Active'}</strong>
                  </span>
                </div>
              ) : (
                <div className="p-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-lg text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>{t('bookings.autoInvoiceNotice')}</span>
                </div>
              )}
            </div>

            {/* If no invoice, ask for Total Agreed Amount */}
            {!hasInvoice && (
              <div className="space-y-1.5">
                <Label htmlFor="totalAgreed" className="text-xs font-semibold">
                  {t('bookings.totalAgreedContract')} <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <IndianRupee className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
                  <Input
                    id="totalAgreed"
                    type="number"
                    min="1"
                    step="any"
                    placeholder="e.g. 50000"
                    value={totalAgreedIfNoInvoice}
                    onChange={(e) => setTotalAgreedIfNoInvoice(e.target.value)}
                    className="pl-9 text-xs font-semibold"
                    required
                  />
                </div>
                <p className="text-[10px] text-muted-foreground">
                  {t('bookings.agreedContractHint')}
                </p>
              </div>
            )}

            {/* Payment Amount */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="payAmount" className="text-xs font-semibold">
                  {t('bookings.paymentAmountReceived')} <span className="text-destructive">*</span>
                </Label>
                {balanceDue > 0 && (
                  <button
                    type="button"
                    onClick={() => handleQuickAmount(balanceDue)}
                    className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                  >
                    {t('bookings.payFullBalance', {
                      amount: `₹${balanceDue.toLocaleString('en-IN')}`,
                    })}
                  </button>
                )}
              </div>
              <div className="relative">
                <IndianRupee className="w-4 h-4 absolute left-3 top-2.5 text-emerald-600 dark:text-emerald-400" />
                <Input
                  id="payAmount"
                  type="number"
                  min="1"
                  step="any"
                  placeholder="e.g. 15000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="pl-9 text-xs font-bold text-foreground"
                  required
                />
              </div>

              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {[5000, 10000, 25000, 50000].map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickAmount(preset)}
                    className="text-[10px] h-6 px-2 py-0 font-medium"
                  >
                    +₹{preset.toLocaleString('en-IN')}
                  </Button>
                ))}
              </div>
            </div>

            {/* Payment Method & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="payMethod" className="text-xs font-semibold">
                  {t('bookings.paymentMode')} <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={paymentMethod}
                  onValueChange={(val: any) => setPaymentMethod(val as PaymentMethod)}
                >
                  <SelectTrigger id="payMethod" className="h-9 text-xs font-medium">
                    <SelectValue placeholder={t('bookings.paymentMode')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={PaymentMethod.UPI} className="text-xs">{t('bookings.paymentMethods.upiApps')}</SelectItem>
                    <SelectItem value={PaymentMethod.BANK_TRANSFER} className="text-xs">{t('bookings.paymentMethods.bankTransferImps')}</SelectItem>
                    <SelectItem value={PaymentMethod.CASH} className="text-xs">{t('bookings.paymentMethods.cashStudio')}</SelectItem>
                    <SelectItem value={PaymentMethod.CARD} className="text-xs">{t('bookings.paymentMethods.card')}</SelectItem>
                    <SelectItem value={PaymentMethod.CHEQUE} className="text-xs">{t('bookings.paymentMethods.cheque')}</SelectItem>
                    <SelectItem value={PaymentMethod.OTHER} className="text-xs">{t('bookings.paymentMethods.otherPortal')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="payDate" className="text-xs font-semibold">
                  {t('bookings.paymentDate')} <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="payDate"
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="text-xs h-9 font-medium"
                    required
                  />
                </div>
              </div>
            </div>

            {/* Transaction Reference */}
            <div className="space-y-1.5">
              <Label htmlFor="txnRef" className="text-xs font-semibold">
                {t('bookings.txnRefLabel')}
              </Label>
              <Input
                id="txnRef"
                type="text"
                placeholder={t('bookings.txnRefPlaceholder')}
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                className="text-xs h-9 font-mono"
              />
            </div>

            {/* Notes / Remarks */}
            <div className="space-y-1.5">
              <Label htmlFor="payNotes" className="text-xs font-semibold">
                {t('bookings.paymentMemoLabel')}
              </Label>
              <Textarea
                id="payNotes"
                rows={2}
                placeholder={t('bookings.paymentMemoPlaceholder')}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="text-xs resize-none"
              />
            </div>

            <DialogFooter className="pt-2 sm:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={isSubmitting}
                className="text-xs h-9"
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-9 gap-1.5"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{t('bookings.recording')}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t('bookings.recordPayment')}</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

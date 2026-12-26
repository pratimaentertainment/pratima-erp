'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'react-qr-code';
import { toast } from 'sonner';
import {
  Landmark,
  QrCode,
  ShieldCheck,
  Eye,
  Save,
  Loader2,
  Info,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { updateStudioPaymentDetailsAction } from '@/actions/payment-settings.actions';
import {
  paymentDetailsFormSchema,
  buildUpiPayUri,
  type StudioPaymentDetails,
} from '@/lib/validations/payment-details.schema';
import { StudioPaymentDetailsCard } from '@/components/finance/studio-payment-details-card';
import { useTranslation } from '@/providers/i18n-context';

interface PaymentSettingsClientProps {
  studioName: string;
  initialDetails: StudioPaymentDetails;
}

export function PaymentSettingsClient({
  studioName,
  initialDetails,
}: PaymentSettingsClientProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isSaving, setIsSaving] = React.useState(false);

  const [accountHolderName, setAccountHolderName] = React.useState(
    initialDetails.accountHolderName || ''
  );
  const [bankName, setBankName] = React.useState(initialDetails.bankName || '');
  const [accountNumber, setAccountNumber] = React.useState(initialDetails.accountNumber || '');
  const [confirmAccountNumber, setConfirmAccountNumber] = React.useState(
    initialDetails.accountNumber || ''
  );
  const [ifscCode, setIfscCode] = React.useState(initialDetails.ifscCode || '');
  const [branchName, setBranchName] = React.useState(initialDetails.branchName || '');
  const [accountType, setAccountType] = React.useState<'CURRENT' | 'SAVINGS'>(
    initialDetails.accountType || 'CURRENT'
  );
  const [upiId, setUpiId] = React.useState(initialDetails.upiId || '');
  const [upiQrImageUrl, setUpiQrImageUrl] = React.useState(initialDetails.upiQrImageUrl || '');
  const [paymentInstructions, setPaymentInstructions] = React.useState(
    initialDetails.paymentInstructions || ''
  );
  const [showOnQuotations, setShowOnQuotations] = React.useState(
    initialDetails.showOnQuotations !== false
  );
  const [showOnInvoices, setShowOnInvoices] = React.useState(
    initialDetails.showOnInvoices !== false
  );
  const [showOnClientPortal, setShowOnClientPortal] = React.useState(
    initialDetails.showOnClientPortal !== false
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const liveDraft = {
    accountHolderName,
    bankName,
    accountNumber,
    confirmAccountNumber,
    ifscCode: ifscCode.toUpperCase(),
    branchName,
    accountType,
    upiId,
    upiQrImageUrl,
    paymentInstructions,
    showOnQuotations,
    showOnInvoices,
    showOnClientPortal,
  };

  const liveUpiUri = buildUpiPayUri({
    upiId,
    payeeName: accountHolderName || studioName,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    const clientCheck = paymentDetailsFormSchema.safeParse(liveDraft);
    if (!clientCheck.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of clientCheck.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      toast.error(clientCheck.error.issues[0]?.message || t('settings.payments.toastCheckFields'));
      return;
    }

    setIsSaving(true);
    try {
      const res = await updateStudioPaymentDetailsAction(liveDraft);
      if (!res.success) {
        toast.error(res.error || t('settings.payments.toastSaveFailed'));
        return;
      }
      toast.success(t('settings.payments.toastSaved'));
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || t('settings.payments.toastSaveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Inputs */}
      <div className="lg:col-span-7 space-y-6">
        <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 px-4 py-3 flex items-start gap-2.5 text-xs text-muted-foreground">
          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <span>
            <strong className="text-foreground">{t('settings.payments.clientReceivingBannerBold')}</strong> {t('settings.payments.clientReceivingBannerBody')}
          </span>
        </div>

        {/* 1. Bank Transfer Details */}
        <Card className="shadow-2xs">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Landmark className="w-4 h-4 text-primary" />
              <span>{t('settings.payments.bankTransferTitle')}</span>
            </CardTitle>
            <CardDescription className="text-xs">
              {t('settings.payments.bankTransferDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="accountHolderName" className="text-xs font-semibold">
                  {t('bookings.accountHolderLabel')}
                </Label>
                <Input
                  id="accountHolderName"
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  placeholder={studioName}
                  className="h-9 text-xs"
                />
                {fieldErrors.accountHolderName && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.accountHolderName}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bankName" className="text-xs font-semibold">
                  {t('bookings.bankNameLabel')}
                </Label>
                <Input
                  id="bankName"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. HDFC Bank / State Bank of India"
                  className="h-9 text-xs"
                />
                {fieldErrors.bankName && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.bankName}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="accountNumber" className="text-xs font-semibold">
                  {t('settings.payments.accountNumberDigitsLabel')}
                </Label>
                <Input
                  id="accountNumber"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="e.g. 50200012345678"
                  inputMode="numeric"
                  className="h-9 text-xs font-mono"
                />
                {fieldErrors.accountNumber && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.accountNumber}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirmAccountNumber" className="text-xs font-semibold">
                  {t('settings.payments.confirmAccountNumberLabel')}
                </Label>
                <Input
                  id="confirmAccountNumber"
                  value={confirmAccountNumber}
                  onChange={(e) => setConfirmAccountNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder={t('settings.payments.reenterAccountPlaceholder')}
                  inputMode="numeric"
                  className="h-9 text-xs font-mono"
                />
                {fieldErrors.confirmAccountNumber && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.confirmAccountNumber}</p>
                )}
                {accountNumber && confirmAccountNumber && accountNumber === confirmAccountNumber && (
                  <p className="text-[11px] text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {t('settings.payments.accountNumbersMatch')}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="ifscCode" className="text-xs font-semibold">
                  {t('bookings.ifscCodeLabel')}
                </Label>
                <Input
                  id="ifscCode"
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="e.g. HDFC0001234"
                  maxLength={11}
                  className="h-9 text-xs font-mono uppercase"
                />
                {fieldErrors.ifscCode && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.ifscCode}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="branchName" className="text-xs font-semibold">
                  {t('settings.payments.branchNameLabel')}
                </Label>
                <Input
                  id="branchName"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder={t('settings.payments.branchNamePlaceholder')}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="accountType" className="text-xs font-semibold">
                  {t('settings.payments.accountTypeLabel')}
                </Label>
                <select
                  id="accountType"
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value === 'SAVINGS' ? 'SAVINGS' : 'CURRENT')}
                  className="w-full h-9 px-2.5 rounded-md border bg-background text-foreground text-xs"
                >
                  <option value="CURRENT">{t('settings.payments.currentAccountOpt')}</option>
                  <option value="SAVINGS">{t('settings.payments.savingsAccountOpt')}</option>
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 2. UPI & Dynamic QR Details */}
        <Card className="shadow-2xs">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <QrCode className="w-4 h-4 text-primary" />
              <span>{t('settings.payments.upiQrTitle')}</span>
            </CardTitle>
            <CardDescription className="text-xs">
              {t('settings.payments.upiQrDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              <div className="sm:col-span-8 space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="upiId" className="text-xs font-semibold">
                    {t('settings.payments.studioUpiLabel')}
                  </Label>
                  <Input
                    id="upiId"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value.trim())}
                    placeholder="e.g. pratimastudio@okaxis or 9822012345@ybl"
                    className="h-9 text-xs font-mono"
                  />
                  {fieldErrors.upiId && (
                    <p className="text-[11px] text-rose-600">{fieldErrors.upiId}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="upiQrImageUrl" className="text-xs font-semibold">
                    {t('settings.payments.customQrUrlLabel')}
                  </Label>
                  <Input
                    id="upiQrImageUrl"
                    value={upiQrImageUrl}
                    onChange={(e) => setUpiQrImageUrl(e.target.value)}
                    placeholder={t('settings.payments.customQrUrlPlaceholder')}
                    className="h-9 text-xs"
                  />
                  {fieldErrors.upiQrImageUrl ? (
                    <p className="text-[11px] text-rose-600">{fieldErrors.upiQrImageUrl}</p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <Info className="w-3 h-3 shrink-0" />
                      <span>{t('settings.payments.customQrZeroStorageHint')}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Mini Live Dynamic QR Preview */}
              <div className="sm:col-span-4 flex flex-col items-center justify-center p-3 rounded-xl border bg-muted/20 text-center space-y-1.5">
                {liveUpiUri ? (
                  <>
                    <div className="p-2 bg-white rounded-lg border shadow-2xs">
                      <QRCode value={liveUpiUri} size={92} level="M" viewBox="0 0 256 256" />
                    </div>
                    <Badge variant="outline" className="text-[9px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                      {t('settings.payments.liveQrReadyBadge')}
                    </Badge>
                  </>
                ) : (
                  <div className="py-6 text-[11px] text-muted-foreground space-y-1">
                    <QrCode className="w-6 h-6 mx-auto opacity-40" />
                    <span>{t('settings.payments.enterUpiHint')}</span>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 3. Payment Instructions & Visibility Toggles */}
        <Card className="shadow-2xs">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-base font-bold">{t('settings.payments.visibilityTitle')}</CardTitle>
            <CardDescription className="text-xs">
              {t('settings.payments.visibilityDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="paymentInstructions" className="text-xs font-semibold">
                {t('settings.payments.clientPaymentNoteLabel')}
              </Label>
              <Input
                id="paymentInstructions"
                value={paymentInstructions}
                onChange={(e) => setPaymentInstructions(e.target.value)}
                placeholder={t('settings.payments.clientPaymentNotePlaceholder')}
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="flex items-center justify-between gap-2 p-3 rounded-lg border bg-muted/20 cursor-pointer">
                <span className="text-xs font-medium">{t('settings.payments.showOnQuotations')}</span>
                <input
                  type="checkbox"
                  checked={showOnQuotations}
                  onChange={(e) => setShowOnQuotations(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-3 rounded-lg border bg-muted/20 cursor-pointer">
                <span className="text-xs font-medium">{t('settings.payments.showOnInvoices')}</span>
                <input
                  type="checkbox"
                  checked={showOnInvoices}
                  onChange={(e) => setShowOnInvoices(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-3 rounded-lg border bg-muted/20 cursor-pointer">
                <span className="text-xs font-medium">{t('settings.payments.showOnClientPortal')}</span>
                <input
                  type="checkbox"
                  checked={showOnClientPortal}
                  onChange={(e) => setShowOnClientPortal(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
              </label>
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Button type="submit" disabled={isSaving} className="px-6 font-semibold gap-2">
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isSaving ? t('settings.payments.savingDetailsBtn') : t('settings.payments.saveBankUpiBtn')}</span>
          </Button>
        </div>
      </div>

      {/* Right Column: Live Client Preview */}
      <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
        <Card className="shadow-2xs">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Eye className="w-4 h-4 text-primary" />
              <span>{t('settings.payments.previewTitle')}</span>
            </CardTitle>
            <CardDescription className="text-xs">
              {t('settings.payments.previewDesc')}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            <StudioPaymentDetailsCard
              bankDetails={liveDraft}
              studioName={studioName}
              amount={25000}
              amountLabel={t('settings.payments.sampleAdvanceLabel')}
              referenceNote="PREVIEW"
              visibilityContext="preview"
            />

            {(!showOnQuotations || !showOnInvoices || !showOnClientPortal) && (
              <div className="p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  {t('settings.payments.hiddenOnPrefix')}{' '}
                  {[
                    !showOnQuotations ? t('nav.quotations') : null,
                    !showOnInvoices ? t('bookings.invoicesLink') : null,
                    !showOnClientPortal ? t('bookings.portalAccessTitle') : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </form>
  );
}

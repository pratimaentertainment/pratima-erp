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
  KeyRound,
  Copy,
  Check,
  Sparkles,
  Lock,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { updateStudioPaymentDetailsAction } from '@/actions/payment-settings.actions';
import {
  saveTenantGuestPaymentSettingsAction,
  type TenantGuestPaymentSettingsDTO,
} from '@/actions/guest-payment.actions';
import { type GuestDeliveryMode } from '@/lib/payments/guest-payment-utils';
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
  initialGatewaySettings?: TenantGuestPaymentSettingsDTO | null;
}

export function PaymentSettingsClient({
  studioName,
  initialDetails,
  initialGatewaySettings = null,
}: PaymentSettingsClientProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isSaving, setIsSaving] = React.useState(false);

  // Guest Photo Checkout & Paid Delivery (BYOP Razorpay + Manual UPI) state
  const [isSavingGateway, setIsSavingGateway] = React.useState(false);
  const [copiedWebhook, setCopiedWebhook] = React.useState(false);
  const [guestDeliveryMode, setGuestDeliveryMode] = React.useState<GuestDeliveryMode>(
    initialGatewaySettings?.guestDeliveryMode || 'PAID_UNLOCK'
  );
  const [manualUpiEnabled, setManualUpiEnabled] = React.useState<boolean>(
    Boolean(initialGatewaySettings?.manualUpiEnabled)
  );
  const [razorpayEnabled, setRazorpayEnabled] = React.useState<boolean>(
    Boolean(initialGatewaySettings?.razorpayEnabled)
  );
  const [clientPaymentsRazorpayEnabled, setClientPaymentsRazorpayEnabled] = React.useState<boolean>(
    Boolean(initialGatewaySettings?.clientPaymentsRazorpayEnabled)
  );
  const [clientPaymentsFeeNote, setClientPaymentsFeeNote] = React.useState<string>(
    initialGatewaySettings?.clientPaymentsFeeNote || ''
  );
  const [razorpayMode, setRazorpayMode] = React.useState<'TEST' | 'LIVE'>(
    initialGatewaySettings?.razorpayMode || 'TEST'
  );
  const [razorpayKeyId, setRazorpayKeyId] = React.useState<string>(
    initialGatewaySettings?.razorpayKeyId || ''
  );
  const [razorpayKeySecret, setRazorpayKeySecret] = React.useState<string>('');
  const [razorpayWebhookSecret, setRazorpayWebhookSecret] = React.useState<string>('');
  const [hasKeySecret, setHasKeySecret] = React.useState<boolean>(
    Boolean(initialGatewaySettings?.hasKeySecret)
  );
  const [hasWebhookSecret, setHasWebhookSecret] = React.useState<boolean>(
    Boolean(initialGatewaySettings?.hasWebhookSecret)
  );
  const [defaultPhotoPriceRupees, setDefaultPhotoPriceRupees] = React.useState<string>(
    initialGatewaySettings?.defaultPhotoPricePaise
      ? String(Math.round(initialGatewaySettings.defaultPhotoPricePaise / 100))
      : '99'
  );
  const [maxDownloadsPerOrder, setMaxDownloadsPerOrder] = React.useState<string>(
    String(initialGatewaySettings?.maxDownloadsPerOrder ?? 5)
  );
  const [accessExpiryDays, setAccessExpiryDays] = React.useState<string>(
    String(initialGatewaySettings?.accessExpiryDays ?? 30)
  );
  const [hasSavedTenantUpi, setHasSavedTenantUpi] = React.useState<boolean>(
    Boolean(initialGatewaySettings?.hasTenantUpiConfigured || initialDetails.upiId)
  );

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
      setHasSavedTenantUpi(Boolean(liveDraft.upiId && liveDraft.upiId.trim()));
      toast.success(t('settings.payments.toastSaved'));
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || t('settings.payments.toastSaveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-8">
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
                    <div className="space-y-1">
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Info className="w-3 h-3 shrink-0" />
                        <span>{t('settings.payments.customQrZeroStorageHint')}</span>
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                        <Info className="w-3 h-3 shrink-0" />
                        <span>{t('settings.payments.merchantQrTip')}</span>
                      </p>
                    </div>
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

      {/* Guest Photo Checkout & Paid Delivery (100% Direct to Studio) */}
      <Card className="shadow-2xs border-primary/20">
        <CardHeader className="pb-4 border-b bg-muted/20">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                <span>{t('settings.payments.guestGatewayTitle')}</span>
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                {t('settings.payments.guestGatewayDesc')}
              </CardDescription>
            </div>
            <Badge variant="outline" className="w-fit text-[11px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 gap-1">
              <Lock className="w-3 h-3" />
              <span>{t('settings.payments.directToStudioBadge')}</span>
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-5 space-y-5">
          <div className="p-3.5 rounded-xl border border-indigo-500/25 bg-indigo-500/5 text-xs space-y-1">
            <p className="font-bold text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
              <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>{t('settings.payments.unifiedByopTitle')}</span>
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {t('settings.payments.unifiedByopDesc')}
            </p>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const parsedRupees = Number(defaultPhotoPriceRupees);
              const pricePaise = Number.isFinite(parsedRupees)
                ? Math.round(parsedRupees * 100)
                : 0;

              setIsSavingGateway(true);
              try {
                const res = await saveTenantGuestPaymentSettingsAction({
                  guestDeliveryMode,
                  manualUpiEnabled,
                  razorpayEnabled,
                  razorpayMode,
                  razorpayKeyId: razorpayKeyId.trim() || null,
                  razorpayKeySecret: razorpayKeySecret.trim() || null,
                  razorpayWebhookSecret: razorpayWebhookSecret.trim() || null,
                  clientPaymentsRazorpayEnabled,
                  clientPaymentsFeeNote: clientPaymentsFeeNote.trim() || null,
                  defaultPhotoPricePaise: pricePaise,
                  maxDownloadsPerOrder: Number(maxDownloadsPerOrder) || 5,
                  accessExpiryDays: Number(accessExpiryDays) || 30,
                });
                if (!res.success || !res.data) {
                  toast.error(res.error || t('settings.payments.guestGatewaySaveFailed'));
                  return;
                }
                setHasKeySecret(res.data.hasKeySecret);
                setHasWebhookSecret(res.data.hasWebhookSecret);
                setHasSavedTenantUpi(res.data.hasTenantUpiConfigured);
                setRazorpayKeySecret('');
                setRazorpayWebhookSecret('');
                toast.success(t('settings.payments.guestGatewaySaved'));
                router.refresh();
              } finally {
                setIsSavingGateway(false);
              }
            }}
            className="space-y-6"
          >
            {/* Delivery Mode & Pricing */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="guest-delivery-mode" className="text-xs font-semibold">
                  {t('settings.payments.guestDeliveryModeLabel')}
                </Label>
                <select
                  id="guest-delivery-mode"
                  value={guestDeliveryMode}
                  onChange={(e) => setGuestDeliveryMode(e.target.value as GuestDeliveryMode)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-2xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="PAID_UNLOCK">{t('settings.payments.modePaidUnlock')}</option>
                  <option value="FREE_WATERMARKED">{t('settings.payments.modeFreeWatermarked')}</option>
                  <option value="FREE_ALL">{t('settings.payments.modeFreeAll')}</option>
                </select>
                <p className="text-[11px] text-muted-foreground">
                  {t('settings.payments.guestDeliveryModeHint')}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="default-photo-price" className="text-xs font-semibold">
                  {t('settings.payments.defaultPhotoPriceLabel')}
                </Label>
                <Input
                  id="default-photo-price"
                  type="number"
                  min={0}
                  max={100000}
                  step={1}
                  value={defaultPhotoPriceRupees}
                  onChange={(e) => setDefaultPhotoPriceRupees(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="max-downloads" className="text-xs font-semibold">
                    {t('settings.payments.maxDownloadsLabel')}
                  </Label>
                  <Input
                    id="max-downloads"
                    type="number"
                    min={1}
                    max={25}
                    value={maxDownloadsPerOrder}
                    onChange={(e) => setMaxDownloadsPerOrder(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="access-expiry" className="text-xs font-semibold">
                    {t('settings.payments.accessExpiryLabel')}
                  </Label>
                  <Input
                    id="access-expiry"
                    type="number"
                    min={1}
                    max={365}
                    value={accessExpiryDays}
                    onChange={(e) => setAccessExpiryDays(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Payment Channels */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Manual UPI */}
              <div className="p-4 rounded-xl border bg-muted/15 space-y-3">
                <label className="flex items-start justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold">{t('settings.payments.manualUpiTitle')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t('settings.payments.manualUpiDesc')}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={manualUpiEnabled}
                    onChange={(e) => setManualUpiEnabled(e.target.checked)}
                    className="h-4 w-4 accent-primary mt-1 shrink-0"
                  />
                </label>

                {!hasSavedTenantUpi && (
                  <div className="p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{t('settings.payments.saveUpiFirstWarning')}</span>
                  </div>
                )}
              </div>

              {/* BYOP Razorpay */}
              <div className="p-4 rounded-xl border bg-muted/15 space-y-3">
                <label className="flex items-start justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold">{t('settings.payments.byopRazorpayTitle')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t('settings.payments.byopRazorpayDesc')}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={razorpayEnabled}
                    onChange={(e) => setRazorpayEnabled(e.target.checked)}
                    className="h-4 w-4 accent-primary mt-1 shrink-0"
                  />
                </label>

                <div className="pt-3 border-t border-border/60 space-y-2.5">
                  <label className="flex items-start justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold">{t('settings.payments.clientRazorpayToggleTitle')}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {t('settings.payments.clientRazorpayToggleDesc')}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={clientPaymentsRazorpayEnabled}
                      onChange={(e) => setClientPaymentsRazorpayEnabled(e.target.checked)}
                      className="h-4 w-4 accent-primary mt-0.5 shrink-0"
                    />
                  </label>

                  {clientPaymentsRazorpayEnabled && (
                    <div className="space-y-1">
                      <Label htmlFor="client-fee-note" className="text-[11px] font-semibold">
                        {t('settings.payments.clientFeeNoteLabel')}
                      </Label>
                      <Input
                        id="client-fee-note"
                        value={clientPaymentsFeeNote}
                        onChange={(e) => setClientPaymentsFeeNote(e.target.value)}
                        placeholder={t('settings.payments.clientFeeNotePlaceholder')}
                        maxLength={120}
                        className="h-8 text-xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Razorpay Credentials (AES-256-GCM Encrypted) */}
            <div className="p-4 rounded-xl border space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-primary" />
                  <span className="text-xs font-semibold uppercase tracking-wide">
                    {t('settings.payments.razorpayCredentialsHeading')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={razorpayMode === 'TEST' ? 'default' : 'outline'}
                    onClick={() => setRazorpayMode('TEST')}
                    className="h-7 px-2.5 text-[11px]"
                  >
                    TEST
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={razorpayMode === 'LIVE' ? 'default' : 'outline'}
                    onClick={() => setRazorpayMode('LIVE')}
                    className="h-7 px-2.5 text-[11px]"
                  >
                    LIVE
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="rzp-key-id" className="text-xs font-semibold">
                    {t('settings.payments.razorpayKeyIdLabel')}
                  </Label>
                  <Input
                    id="rzp-key-id"
                    value={razorpayKeyId}
                    onChange={(e) => setRazorpayKeyId(e.target.value)}
                    placeholder={razorpayMode === 'LIVE' ? 'rzp_live_xxxxxxxxxxxx' : 'rzp_test_xxxxxxxxxxxx'}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="rzp-key-secret" className="text-xs font-semibold">
                      {t('settings.payments.razorpayKeySecretLabel')}
                    </Label>
                    {hasKeySecret && (
                      <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                        {t('settings.payments.secretSavedBadge')}
                      </Badge>
                    )}
                  </div>
                  <Input
                    id="rzp-key-secret"
                    type="password"
                    autoComplete="new-password"
                    value={razorpayKeySecret}
                    onChange={(e) => setRazorpayKeySecret(e.target.value)}
                    placeholder={
                      hasKeySecret
                        ? t('settings.payments.secretLeaveBlankPlaceholder')
                        : t('settings.payments.secretEnterPlaceholder')
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="rzp-webhook-secret" className="text-xs font-semibold">
                      {t('settings.payments.razorpayWebhookSecretLabel')}
                    </Label>
                    {hasWebhookSecret && (
                      <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                        {t('settings.payments.secretSavedBadge')}
                      </Badge>
                    )}
                  </div>
                  <Input
                    id="rzp-webhook-secret"
                    type="password"
                    autoComplete="new-password"
                    value={razorpayWebhookSecret}
                    onChange={(e) => setRazorpayWebhookSecret(e.target.value)}
                    placeholder={
                      hasWebhookSecret
                        ? t('settings.payments.secretLeaveBlankPlaceholder')
                        : t('settings.payments.webhookSecretEnterPlaceholder')
                    }
                  />
                </div>
              </div>

              {initialGatewaySettings?.webhookUrl && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    {t('settings.payments.webhookUrlLabel')}
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={initialGatewaySettings.webhookUrl}
                      className="font-mono text-xs bg-muted/40"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(initialGatewaySettings.webhookUrl);
                        setCopiedWebhook(true);
                        toast.success(t('settings.payments.webhookCopiedToast'));
                        setTimeout(() => setCopiedWebhook(false), 2000);
                      }}
                      className="shrink-0 gap-1.5"
                    >
                      {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{t('settings.payments.copyBtn')}</span>
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {t('settings.payments.webhookUrlHint')}
                  </p>
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg border border-sky-500/20 bg-sky-500/5 text-[11px] text-sky-900 dark:text-sky-200 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
              <span>{t('settings.payments.storageProviderPaidHint')}</span>
            </div>

            <div className="flex items-center justify-end">
              <Button type="submit" disabled={isSavingGateway} className="px-6 font-semibold gap-2">
                {isSavingGateway ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>
                  {isSavingGateway
                    ? t('settings.payments.savingGatewayBtn')
                    : t('settings.payments.saveGatewayBtn')}
                </span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

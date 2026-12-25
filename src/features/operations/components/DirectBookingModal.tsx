'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Sparkles,
  User,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Clock,
  Plus,
  Trash2,
  CreditCard,
  CheckCircle2,
  Loader2,
  DollarSign,
  Package,
} from 'lucide-react';
import { toast } from 'sonner';
import { createDirectBookingAction, DirectBookingFormValues } from '@/actions/direct-booking.actions';
import { getActivePackagesWithItemsAction } from '@/actions/package.actions';
import { PaymentMethod } from '@prisma/client';
import { useTranslation } from '@/providers/i18n-context';

export interface DirectBookingModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (bookingId: string) => void;
  initialDate?: string;
}

const CATEGORY_PRESETS: Array<{ value: string; key: string }> = [
  { value: 'Wedding', key: 'bookings.categories.wedding' },
  { value: 'Pre-Wedding', key: 'bookings.categories.preWedding' },
  { value: 'Reception', key: 'bookings.categories.reception' },
  { value: 'Engagement', key: 'bookings.categories.engagement' },
  { value: 'Haldi & Mehendi', key: 'bookings.categories.haldiMehendi' },
  { value: 'Maternity', key: 'bookings.categories.maternity' },
  { value: 'Corporate', key: 'bookings.categories.corporate' },
];

interface SubEventRow {
  name: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  locationVenue: string;
}

export function DirectBookingModal({
  isOpen,
  onOpenChange,
  onSuccess,
  initialDate,
}: DirectBookingModalProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [packages, setPackages] = React.useState<any[]>([]);
  const [isLoadingPackages, setIsLoadingPackages] = React.useState(false);

  // Form State
  const defaultDate = initialDate || new Date().toISOString().split('T')[0];
  const [clientName, setClientName] = React.useState('');
  const [clientPhone, setClientPhone] = React.useState('');
  const [clientEmail, setClientEmail] = React.useState('');
  const [clientCity, setClientCity] = React.useState('');
  const [category, setCategory] = React.useState('Wedding');
  const [title, setTitle] = React.useState('');
  const [startDate, setStartDate] = React.useState(defaultDate);
  const [location, setLocation] = React.useState('');
  const [notes, setNotes] = React.useState('');

  // Packages & Financials
  const [selectedPackageId, setSelectedPackageId] = React.useState<string>('');
  const [selectedPackageName, setSelectedPackageName] = React.useState<string>('');
  const [agreedTotalAmount, setAgreedTotalAmount] = React.useState<number>(100000);
  const [advancePaymentAmount, setAdvancePaymentAmount] = React.useState<number>(25000);
  const [paymentMode, setPaymentMode] = React.useState<PaymentMethod>(PaymentMethod.UPI);
  const [paymentReference, setPaymentReference] = React.useState('');

  // Sub-Events
  const [subEvents, setSubEvents] = React.useState<SubEventRow[]>([
    {
      name: 'Main Ceremony & Shoot',
      eventDate: defaultDate,
      startTime: '09:00',
      endTime: '21:00',
      locationVenue: '',
    },
  ]);

  // Load active master packages
  React.useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => {
        if (!cancelled) setIsLoadingPackages(true);
        return getActivePackagesWithItemsAction();
      })
      .then((res: any) => {
        if (cancelled) return;
        if (Array.isArray(res)) {
          setPackages(res);
        } else if (res?.data && Array.isArray(res.data)) {
          setPackages(res.data);
        }
      })
      .catch((err) => console.error('[LOAD_PACKAGES_ERROR]', err))
      .finally(() => {
        if (!cancelled) setIsLoadingPackages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleClientNameChange = (nextName: string) => {
    setClientName(nextName);
    if (nextName.trim()) {
      setTitle(`${nextName.trim()}'s ${category}`);
    }
  };

  const handleCategoryChange = (nextCategory: string) => {
    setCategory(nextCategory);
    if (clientName.trim()) {
      setTitle(`${clientName.trim()}'s ${nextCategory}`);
    }
  };

  // Handle Package Selection
  const handleSelectPackage = (pkg: any) => {
    setSelectedPackageId(pkg.id);
    setSelectedPackageName(pkg.name);
    const price = Number(pkg.basePrice) || 0;
    if (price > 0) {
      setAgreedTotalAmount(price);
      setAdvancePaymentAmount(Math.round(price * 0.25)); // 25% default advance token
    }
  };

  // Add / Remove Sub-Event
  const handleAddSubEvent = () => {
    setSubEvents((prev) => [
      ...prev,
      {
        name: `${category} Function ${prev.length + 1}`,
        eventDate: startDate,
        startTime: '10:00',
        endTime: '18:00',
        locationVenue: location,
      },
    ]);
  };

  const handleRemoveSubEvent = (index: number) => {
    if (subEvents.length <= 1) {
      toast.error(t('bookings.toastNeedOneFunction'));
      return;
    }
    setSubEvents((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubEventChange = (index: number, field: keyof SubEventRow, val: string) => {
    setSubEvents((prev) =>
      prev.map((sub, i) => (i === index ? { ...sub, [field]: val } : sub))
    );
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!clientName.trim() || clientName.trim().length < 2) {
      toast.error(t('bookings.toastClientNameMin'));
      return;
    }

    if (!clientPhone.trim() || clientPhone.trim().length < 5) {
      toast.error(t('bookings.toastValidPhone'));
      return;
    }

    if (!title.trim()) {
      toast.error(t('bookings.toastTitleRequired'));
      return;
    }

    if (agreedTotalAmount < 0) {
      toast.error(t('bookings.toastNegativeTotal'));
      return;
    }

    try {
      setIsSubmitting(true);

      const payload: DirectBookingFormValues = {
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        clientEmail: clientEmail.trim() || null,
        clientCity: clientCity.trim() || null,
        title: title.trim(),
        category,
        startDate,
        endDate: subEvents[subEvents.length - 1]?.eventDate || startDate,
        location: location.trim() || null,
        notes: notes.trim() || null,
        packageId: selectedPackageId || null,
        packageName: selectedPackageName || null,
        agreedTotalAmount,
        advancePaymentAmount,
        paymentMode,
        paymentReference: paymentReference.trim() || null,
        subEvents: subEvents.map((s) => ({
          name: s.name,
          eventDate: s.eventDate,
          startTime: s.startTime,
          endTime: s.endTime,
          locationVenue: s.locationVenue || location.trim() || null,
        })),
      };

      const res = await createDirectBookingAction(payload);

      if (res.success && res.data?.bookingId) {
        if (res.data.initialPortalPin) {
          toast.success(
            t('bookings.toastDirectConfirmedPin', {
              number: res.data.bookingNumber || '',
              pin: res.data.initialPortalPin,
            }),
            {
              description: t('bookings.toastDirectPinDesc'),
              duration: 9000,
            }
          );
        } else {
          toast.success(t('bookings.toastDirectConfirmed', { number: res.data.bookingNumber || '' }));
        }
        onOpenChange(false);
        if (onSuccess) {
          onSuccess(res.data.bookingId);
        }
        router.push(`/operations/bookings/${res.data.bookingId}`);
      } else {
        toast.error(res.error || t('bookings.toastDirectFailed'));
      }
    } catch (err: any) {
      console.error('[DIRECT_BOOKING_ERROR]', err);
      toast.error(err?.message || t('quotations.toastSubmitError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl bg-background rounded-2xl p-6 max-h-[92vh] overflow-y-auto border shadow-2xl">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-xl font-bold flex items-center gap-2">
                  {t('bookings.directModalTitle')}
                  <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-[10px]">
                    {t('bookings.walkInConfirmed')}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {t('bookings.directModalDesc')}
                </DialogDescription>
              </div>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6 pt-3">
          {/* SECTION 1: CLIENT DETAILS */}
          <div className="p-4 rounded-xl border bg-muted/30 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <User className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {t('bookings.step1Client')}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">
                  {t('bookings.clientFullName')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  required
                  placeholder={t('bookings.clientNamePlaceholder')}
                  value={clientName}
                  onChange={(e) => handleClientNameChange(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">
                  {t('bookings.phoneWhatsapp')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  required
                  placeholder="e.g. +91 98765 43210"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.emailOptional')}</Label>
                <Input
                  type="email"
                  placeholder="e.g. client@example.com"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.cityRegion')}</Label>
                <Input
                  placeholder={t('bookings.cityPlaceholder')}
                  value={clientCity}
                  onChange={(e) => setClientCity(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>
          </div>

          {/* SECTION 2: EVENT CATEGORY & TITLE */}
          <div className="p-4 rounded-xl border bg-muted/30 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {t('bookings.step2Classification')}
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">{t('bookings.eventCategory')}</Label>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_PRESETS.map((cat) => (
                  <Button
                    key={cat.value}
                    type="button"
                    size="sm"
                    variant={category === cat.value ? 'default' : 'outline'}
                    onClick={() => handleCategoryChange(cat.value)}
                    className="text-xs h-7 px-3"
                  >
                    {t(cat.key)}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.projectTitle')}</Label>
                <Input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('bookings.projectTitlePlaceholder')}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.shootStartDate')}</Label>
                <Input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setSubEvents((prev) =>
                      prev.map((s, idx) => (idx === 0 ? { ...s, eventDate: e.target.value } : s))
                    );
                  }}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">{t('bookings.venueMainLocation')}</Label>
              <Input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder={t('bookings.venueMainPlaceholder')}
                className="h-9 text-xs"
              />
            </div>
          </div>

          {/* SECTION 3: MASTER PACKAGE & FINANCIALS */}
          <div className="p-4 rounded-xl border bg-muted/30 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <Package className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {t('bookings.step3PackagePricing')}
              </div>
              {selectedPackageName && (
                <Badge variant="secondary" className="text-xs font-mono">
                  {selectedPackageName}
                </Badge>
              )}
            </div>

            {/* Quick-Select Master Packages */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('bookings.quickSelectPackage')}</Label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {packages.slice(0, 4).map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => handleSelectPackage(pkg)}
                    className={`p-2.5 rounded-lg border text-left transition-all ${
                      selectedPackageId === pkg.id
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                        : 'border-border hover:border-emerald-500/40 bg-background'
                    }`}
                  >
                    <div className="font-semibold text-xs line-clamp-1">{pkg.name}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      ₹{Number(pkg.basePrice).toLocaleString('en-IN')}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Financial Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">
                  {t('bookings.agreedTotalAmount')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  type="number"
                  min="0"
                  required
                  value={agreedTotalAmount}
                  onChange={(e) => setAgreedTotalAmount(Number(e.target.value) || 0)}
                  className="h-9 text-xs font-semibold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.advanceReceivedNow')}</Label>
                <Input
                  type="number"
                  min="0"
                  value={advancePaymentAmount}
                  onChange={(e) => setAdvancePaymentAmount(Number(e.target.value) || 0)}
                  className="h-9 text-xs text-emerald-600 dark:text-emerald-400 font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.paymentMode')}</Label>
                <Select
                  value={paymentMode}
                  onValueChange={(val) => setPaymentMode(val as PaymentMethod)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={PaymentMethod.UPI}>{t('bookings.paymentMethods.upiQr')}</SelectItem>
                    <SelectItem value={PaymentMethod.CASH}>{t('bookings.paymentMethods.cash')}</SelectItem>
                    <SelectItem value={PaymentMethod.BANK_TRANSFER}>{t('bookings.paymentMethods.bankTransferNeft')}</SelectItem>
                    <SelectItem value={PaymentMethod.CARD}>{t('bookings.paymentMethods.card')}</SelectItem>
                    <SelectItem value={PaymentMethod.CHEQUE}>{t('bookings.paymentMethods.cheque')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {advancePaymentAmount > 0 && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('bookings.paymentRefOptional')}</Label>
                <Input
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder={t('bookings.paymentRefPlaceholder')}
                  className="h-9 text-xs"
                />
              </div>
            )}
          </div>

          {/* SECTION 4: SUB-EVENTS (FUNCTIONS) */}
          <div className="p-4 rounded-xl border bg-muted/30 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {t('bookings.step4SubEvents', { count: subEvents.length })}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddSubEvent}
                className="text-xs h-7 gap-1"
              >
                <Plus className="w-3 h-3" />
                {t('bookings.addFunction')}
              </Button>
            </div>

            <div className="space-y-2">
              {subEvents.map((sub, index) => (
                <div
                  key={index}
                  className="p-3 rounded-lg border bg-background grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                >
                  <div className="sm:col-span-4">
                    <Input
                      placeholder={t('bookings.functionNamePlaceholder')}
                      value={sub.name}
                      onChange={(e) => handleSubEventChange(index, 'name', e.target.value)}
                      className="h-8 text-xs font-medium"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <Input
                      type="date"
                      value={sub.eventDate}
                      onChange={(e) => handleSubEventChange(index, 'eventDate', e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <Input
                      placeholder={t('bookings.venueHallPlaceholder')}
                      value={sub.locationVenue}
                      onChange={(e) => handleSubEventChange(index, 'locationVenue', e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="sm:col-span-1 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveSubEvent(index)}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="flex items-center justify-between pt-2 border-t">
            <div className="text-xs text-muted-foreground">
              {t('bookings.balanceDueAfterAdvance')}{' '}
              <span className="font-bold text-foreground">
                ₹{Math.max(0, agreedTotalAmount - advancePaymentAmount).toLocaleString('en-IN')}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t('bookings.creatingProject')}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    {t('bookings.confirmInitProject')}
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

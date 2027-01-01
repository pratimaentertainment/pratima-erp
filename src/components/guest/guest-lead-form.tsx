'use client';

import * as React from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { guestLeadSchema, type GuestLeadFormValues } from '@/schemas/guest-lead.schema';
import { submitGuestLeadAction } from '@/actions/guest.actions';
import {
  CheckCircle2,
  Sparkles,
  Phone,
  User,
  Calendar,
  AlertCircle,
  Loader2,
  ShieldCheck,
  ArrowRight,
  MapPin,
} from 'lucide-react';

export interface ActiveEventOption {
  id: string;
  label: string;
  startDate: string;
  location?: string | null;
  selectionId?: string | null;
  isCollectionReady?: boolean;
}

export interface GuestLeadFormProps {
  tenantId: string;
  studioName: string;
  studioLogoUrl?: string | null;
  activeEvents: ActiveEventOption[];
  initialSelectionId?: string | null;
  initialSelectionTitle?: string | null;
  initialBookingId?: string | null;
}

export function GuestLeadForm({
  tenantId,
  studioName,
  activeEvents,
  initialSelectionId = null,
  initialSelectionTitle = null,
  initialBookingId = null,
}: GuestLeadFormProps) {
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [submissionError, setSubmissionError] = React.useState<string | null>(null);
  const [isSuccess, setIsSuccess] = React.useState(false);
  const [submittedData, setSubmittedData] = React.useState<{
    guestName: string;
    whatsappNumber: string;
    eventTitle?: string;
    matchToken?: string;
    matchReady?: boolean;
  } | null>(null);

  const defaultBookingId =
    initialBookingId || (activeEvents.length === 1 ? activeEvents[0].id : '');
  const defaultSelectionId =
    initialSelectionId ||
    (activeEvents.length === 1 ? activeEvents[0].selectionId || '' : '');

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    watch,
    reset,
    formState: { errors },
  } = useForm<GuestLeadFormValues>({
    resolver: zodResolver(guestLeadSchema) as any,
    defaultValues: {
      bookingId: defaultBookingId,
      selectionId: defaultSelectionId,
      guestName: '',
      whatsappNumber: '',
      consentAccepted: false,
      marketingOptIn: false,
    },
  });

  const selectedBookingId = watch('bookingId');
  const consentAccepted = watch('consentAccepted');

  const handleSelectEvent = (evt: ActiveEventOption) => {
    setValue('bookingId', evt.id, { shouldValidate: true });
    setValue('selectionId', evt.selectionId || '', { shouldValidate: true });
    setSubmissionError(null);
  };

  const onSubmit = async (values: GuestLeadFormValues) => {
    if (activeEvents.length > 1 && !values.bookingId) {
      setError('bookingId', { message: 'Please select which client event you are attending.' });
      return;
    }

    try {
      setIsSubmitting(true);
      setSubmissionError(null);

      const res = await submitGuestLeadAction(values, tenantId);

      if (!res.success) {
        setSubmissionError(res.error || 'Failed to submit details. Please try again.');
        return;
      }

      setSubmittedData({
        guestName: values.guestName,
        whatsappNumber: res.data?.whatsappNumber || values.whatsappNumber,
        eventTitle: res.data?.eventTitle,
        matchToken: res.data?.matchToken,
        matchReady: res.data?.matchReady,
      });
      setIsSuccess(true);
    } catch (err: any) {
      setSubmissionError(err.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForAnotherGuest = () => {
    reset({
      bookingId: defaultBookingId,
      selectionId: defaultSelectionId,
      guestName: '',
      whatsappNumber: '',
      consentAccepted: false,
      marketingOptIn: false,
    });
    setIsSuccess(false);
    setSubmittedData(null);
    setSubmissionError(null);
  };

  if (isSuccess && submittedData) {
    return (
      <div className="bg-card border border-border shadow-xl rounded-2xl p-6 sm:p-8 text-center space-y-6 animate-in fade-in zoom-in-95 duration-300">
        <div className="relative mx-auto w-20 h-20 bg-emerald-500/10 rounded-full flex items-center justify-center text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-12 h-12" />
          <div className="absolute -top-1 -right-1 bg-primary text-primary-foreground p-1 rounded-full shadow">
            <Sparkles className="w-4 h-4" />
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground">
            You&apos;re Registered{submittedData.eventTitle ? '!' : `, ${submittedData.guestName}!`}
          </h2>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto leading-relaxed">
            {submittedData.eventTitle ? (
              <>
                You are registered for <strong className="text-foreground">{submittedData.eventTitle}</strong>.
                {submittedData.matchReady
                  ? ' Event photos are ready! Open your personal link below to upload a quick selfie and view your photos.'
                  : ' When event photos are uploaded & ready, you will receive your personal link on WhatsApp to upload a selfie and view/download your photos.'}
              </>
            ) : (
              'Your WhatsApp contact is registered with the studio. We will reach out with gallery updates and studio news.'
            )}
          </p>
        </div>

        <div className="bg-muted/40 border rounded-xl p-4 text-left space-y-3 text-xs">
          {submittedData.eventTitle && (
            <div className="flex items-center justify-between pb-2 border-b border-border/50 gap-2">
              <span className="text-muted-foreground flex items-center gap-1.5 shrink-0">
                <Calendar className="w-3.5 h-3.5 text-primary" /> Event
              </span>
              <span className="font-semibold text-foreground truncate max-w-[210px]">
                {submittedData.eventTitle}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-muted-foreground flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-emerald-600" /> WhatsApp Delivery
            </span>
            <span className="font-mono font-semibold text-foreground">
              +{submittedData.whatsappNumber}
            </span>
          </div>
        </div>

        {submittedData.matchReady && submittedData.matchToken && (
          <Link
            href={`/guest/match/${encodeURIComponent(submittedData.matchToken)}`}
            className="w-full h-11 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-all"
          >
            <Sparkles className="w-4 h-4" />
            <span>Open Match Gallery &amp; Upload Selfie</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        )}

        <button
          type="button"
          onClick={handleResetForAnotherGuest}
          className="w-full py-3 px-4 rounded-xl border border-input bg-background hover:bg-muted font-medium text-sm text-foreground transition-all flex items-center justify-center gap-2"
        >
          <User className="w-4 h-4" /> Register Another Guest
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="bg-card border border-border shadow-xl rounded-2xl p-5 sm:p-7 space-y-5"
    >
      {submissionError && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{submissionError}</span>
        </div>
      )}

      {initialSelectionTitle && activeEvents.length === 0 && (
        <div className="p-2.5 bg-primary/5 border border-primary/20 rounded-xl text-xs flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Event Gallery:</span>
          <span className="font-semibold text-foreground truncate">{initialSelectionTitle}</span>
        </div>
      )}

      {/* Today's Client / Event Picker (IST) */}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-foreground flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-primary" />
            <span>Today&apos;s Shoot / Client Event</span>
          </span>
          {activeEvents.length > 1 && (
            <span className="text-[10px] text-rose-600 font-semibold">Required</span>
          )}
        </label>

        {activeEvents.length === 1 ? (
          <div className="p-3.5 rounded-xl border border-primary/30 bg-primary/5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-foreground">{activeEvents[0].label}</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/15 text-primary">
                Today&apos;s Shoot
              </span>
            </div>
            {activeEvents[0].location && (
              <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                <span>{activeEvents[0].location}</span>
              </p>
            )}
          </div>
        ) : activeEvents.length > 1 ? (
          <div className="space-y-2">
            {activeEvents.map((evt) => {
              const checked = selectedBookingId === evt.id;
              return (
                <button
                  key={evt.id}
                  type="button"
                  onClick={() => handleSelectEvent(evt)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-3 ${
                    checked
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-border bg-background hover:bg-muted/40'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-semibold text-foreground truncate">
                      {evt.label}
                    </div>
                    {evt.location && (
                      <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{evt.location}</span>
                      </div>
                    )}
                  </div>
                  <div
                    className={`mt-0.5 h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                      checked ? 'border-primary bg-primary' : 'border-muted-foreground/40'
                    }`}
                  >
                    {checked && <div className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="p-3 rounded-xl border border-dashed text-xs text-muted-foreground bg-muted/20 leading-relaxed">
            No shoot is scheduled for today — you can still register for studio updates &amp; offers.
          </div>
        )}

        {errors.bookingId && (
          <p className="text-[11px] text-rose-500">{errors.bookingId.message}</p>
        )}
      </div>

      {/* Field 2: Guest Name */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <User className="w-3.5 h-3.5 text-primary" />
          Your Full Name
        </label>
        <div className="relative">
          <input
            type="text"
            placeholder="e.g. Rahul Sharma"
            {...register('guestName')}
            className="w-full h-11 pl-10 pr-3 rounded-xl border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
          />
          <User className="w-4 h-4 text-muted-foreground absolute left-3.5 top-3.5" />
        </div>
        {errors.guestName && (
          <p className="text-[11px] text-rose-500">{errors.guestName.message}</p>
        )}
      </div>

      {/* Field 3: WhatsApp Mobile Number */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-foreground flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-emerald-600" />
            WhatsApp Number
          </span>
          <span className="text-[10px] text-muted-foreground">For photo link delivery</span>
        </label>
        <div className="relative flex rounded-xl border border-input overflow-hidden focus-within:ring-2 focus-within:ring-primary/40 focus-within:border-primary transition-all">
          <div className="bg-muted px-3 flex items-center text-xs font-semibold text-muted-foreground border-r border-input">
            🇮🇳 +91
          </div>
          <input
            type="tel"
            placeholder="98765 43210"
            maxLength={14}
            {...register('whatsappNumber')}
            className="w-full h-11 px-3 bg-background text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
          />
        </div>
        {errors.whatsappNumber && (
          <p className="text-[11px] text-rose-500">{errors.whatsappNumber.message}</p>
        )}
      </div>

      {/* Split Consent Checkboxes (DPDP Compliant) */}
      <div className="space-y-2 pt-1">
        <label
          htmlFor="guest-photo-consent"
          className="flex items-start gap-2.5 p-3 rounded-xl border border-border bg-muted/30 cursor-pointer text-[11px] leading-relaxed text-muted-foreground hover:bg-muted/50 transition-colors"
        >
          <input
            id="guest-photo-consent"
            type="checkbox"
            {...register('consentAccepted')}
            className="mt-0.5 h-4 w-4 rounded border-input accent-primary shrink-0 cursor-pointer"
          />
          <span>
            Send me my event photo link on WhatsApp when photos are ready (and store my name &amp;
            WhatsApp number with <strong className="text-foreground">{studioName}</strong> strictly for photo delivery).
          </span>
        </label>
        {errors.consentAccepted && (
          <p className="text-[11px] text-rose-500">{errors.consentAccepted.message}</p>
        )}

        <label
          htmlFor="guest-marketing-optin"
          className="flex items-start gap-2.5 p-3 rounded-xl border border-border/70 bg-background cursor-pointer text-[11px] leading-relaxed text-muted-foreground hover:bg-muted/30 transition-colors"
        >
          <input
            id="guest-marketing-optin"
            type="checkbox"
            {...register('marketingOptIn')}
            className="mt-0.5 h-4 w-4 rounded border-input accent-primary shrink-0 cursor-pointer"
          />
          <span>
            Receive occasional studio offers &amp; discounts on WhatsApp from{' '}
            <strong className="text-foreground">{studioName}</strong> (optional — reply STOP anytime).
          </span>
        </label>
      </div>

      <div className="pt-1">
        <button
          type="submit"
          disabled={isSubmitting || !consentAccepted}
          className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm shadow-lg shadow-primary/20 hover:shadow-primary/30 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Registering...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Register for Event Photos</span>
              <ArrowRight className="w-4 h-4 ml-0.5" />
            </>
          )}
        </button>
        <p className="text-[10px] text-center text-muted-foreground mt-2 flex items-center justify-center gap-1">
          <ShieldCheck className="w-3 h-3 text-emerald-600" />
          <span>No selfie needed right now — you will upload your selfie when opening your gallery link.</span>
        </p>
      </div>
    </form>
  );
}

'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { submitPortalPaymentClaimAction } from '@/actions/manual-payment-claim.actions';
import { CLAIM_PAYMENT_METHODS, type ClaimPaymentMethod } from '@/lib/payments/manual-payment-claim-utils';

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}
import {
  Camera,
  Calendar,
  Clock,
  MapPin,
  Phone,
  Mail,
  MessageSquare,
  CreditCard,
  ArrowRight,
  ArrowDownToLine,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Download,
  Image as ImageIcon,
  BookOpen,
  HelpCircle,
  Building,
  Check,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { JourneyTracker } from '@/components/portal/journey-tracker';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { ClientVideoDeliverablesView, ClientVideoTask } from '@/components/features/portal/video-review/client-video-deliverables-view';
import { formatMoney } from '@/lib/currency';
import { formatDate } from '@/lib/date';
import { cn } from '@/lib/utils';
import { StudioPaymentDetailsCard } from '@/components/finance/studio-payment-details-card';
import { hasPaymentDetails, normalizePaymentDetails } from '@/lib/validations/payment-details.schema';
import { buildGoogleMapsUrl, formatTimeDisplay } from '@/lib/utils/sub-event-schedule';
import {
  filterClientVisibleBoards,
  getClientBoardAccessModeLabel,
  getClientBoardStatusLabel,
  resolveActionCenterCta,
} from '@/lib/portal/client-portal-utils';

export interface ClientDashboardData {
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
    whatsapp: string | null;
  };
  tenant: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    logoUrl: string | null;
    slug: string | null;
    website: string | null;
    bio: string | null;
    bankDetails?: unknown;
  };
  activeBooking: {
    id: string;
    bookingNumber: string;
    title: string;
    startDate: string;
    endDate: string;
    status: string;
    journeyStatus: string;
    shootCompletedAt?: string | null;
    rawDataStatus?: string | null;
    rawDataBackedUpAt?: string | null;
    photoPostProdStatus?: string | null;
    videoPostProdStatus?: string | null;
    albumClientApproved?: boolean | null;
    videoClientApproved?: boolean | null;
    clientApprovedAt?: string | null;
    deliverableStatus?: string | null;
    deliveredAt?: string | null;
    location: string | null;
    notes: string | null;
    subEvents: Array<{
      id: string;
      name: string;
      eventDate: string;
      startTime: string;
      endTime: string | null;
      eventStartTime?: string | null;
      location: string | null;
      venueAddress?: string | null;
      googleMapsUrl?: string | null;
    }>;
    activeSelectionId?: string | null;
    activeSelectionTitle?: string | null;
    activeAlbumId?: string | null;
    activeAlbumTitle?: string | null;
  } | null;
  financials: {
    totalAmount: number;
    paidAmount: number;
    pendingDue: number;
    currency: string;
    invoiceId?: string | null;
    invoiceNumber?: string | null;
    invoiceStatus?: string | null;
    payments: Array<{
      id: string;
      receiptNumber: string;
      amount: number;
      date: string;
      method: string;
    }>;
    clientOnlinePayments?: {
      canPayOnlineRazorpay?: boolean;
      razorpayMode?: 'TEST' | 'LIVE';
      feeNote?: string | null;
    } | null;
    paymentClaims?: Array<{
      claimNumber: string;
      amountPaise: number;
      paymentMethod: string;
      status: string;
      submittedAt: string;
      rejectionReason: string | null;
    }>;
  };
  allBookings: Array<{
    id: string;
    bookingNumber: string;
    title: string;
    startDate: string;
    journeyStatus: string;
  }>;
  selections: Array<{
    id: string;
    title: string;
    status: string;
    galleryMode: 'SELECTION' | 'DELIVERY' | string;
    allowDownloads?: boolean;
    expiresAt: string | null;
    itemCount: number;
    eventBookingTitle?: string | null;
    eventBookingNumber?: string | null;
  }>;
  albums: Array<{
    id: string;
    title: string;
    status: string;
    totalSheets: number;
  }>;
  videoTasks?: ClientVideoTask[];
  accessCode?: string;
}

interface ClientDashboardClientProps {
  data: ClientDashboardData;
}

export function ClientDashboardClient({ data }: ClientDashboardClientProps) {
  const router = useRouter();
  const { customer, tenant, activeBooking, financials, allBookings, selections, albums, videoTasks = [] } = data;
  const [selectedBookingId, setSelectedBookingId] = useState(activeBooking?.id || '');
  const [utrModalOpen, setUtrModalOpen] = useState(false);
  const [portalClaimAmount, setPortalClaimAmount] = useState(() =>
    financials.pendingDue > 0 ? String(financials.pendingDue) : ''
  );
  const [portalClaimMethod, setPortalClaimMethod] = useState<ClaimPaymentMethod>('UPI');
  const [portalClaimUtr, setPortalClaimUtr] = useState('');
  const [portalClaimNote, setPortalClaimNote] = useState('');
  const [isSubmittingPortalClaim, setIsSubmittingPortalClaim] = useState(false);
  const [localPortalClaims, setLocalPortalClaims] = useState(financials.paymentClaims || []);
  const [isStartingPortalRazorpay, setIsStartingPortalRazorpay] = useState(false);

  const handlePortalRazorpayPay = async () => {
    if (
      !financials.clientOnlinePayments?.canPayOnlineRazorpay ||
      financials.pendingDue <= 0 ||
      (!financials.invoiceId && !activeBooking?.id)
    ) {
      return;
    }

    setIsStartingPortalRazorpay(true);
    try {
      const orderRes = await fetch('/api/client/payments/razorpay/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType: 'PORTAL',
          invoiceId: financials.invoiceId || null,
          bookingId: activeBooking?.id || null,
          requestedAmountInr: financials.pendingDue,
        }),
      });
      const orderJson = await orderRes.json();
      if (!orderRes.ok || !orderJson?.success || !orderJson?.data) {
        toast.error(orderJson?.error || 'Could not initiate online Razorpay payment.');
        return;
      }

      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !(window as any).Razorpay) {
        toast.error('Could not load Razorpay Checkout. Please use Manual UPI / Bank Transfer below.');
        return;
      }

      const orderData = orderJson.data;
      const rzp = new (window as any).Razorpay({
        key: orderData.razorpayKeyId,
        amount: orderData.amountPaise,
        currency: orderData.currency || 'INR',
        name: tenant.name,
        description: `Balance Payment - ${financials.invoiceNumber || activeBooking?.bookingNumber || 'Booking'}`,
        order_id: orderData.razorpayOrderId,
        prefill: orderData.prefill,
        theme: { color: '#4f46e5' },
        handler: async (response: any) => {
          try {
            const verifyRes = await fetch('/api/client/payments/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderId: orderData.orderId,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });
            const verifyJson = await verifyRes.json();
            if (!verifyRes.ok || !verifyJson?.success) {
              toast.error(verifyJson?.error || 'Payment verification failed.');
              return;
            }
            toast.success('Online payment verified and receipt recorded!');
            router.refresh();
          } catch {
            toast.error('Failed to verify online payment.');
          }
        },
      });
      rzp.open();
    } catch {
      toast.error('Network error while starting online payment.');
    } finally {
      setIsStartingPortalRazorpay(false);
    }
  };

  const handlePortalClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(portalClaimAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Please enter a valid payment amount.');
      return;
    }
    if (!portalClaimUtr.trim() || portalClaimUtr.trim().length < 8) {
      toast.error('Please enter your 8–32 character UPI UTR or bank reference.');
      return;
    }
    try {
      setIsSubmittingPortalClaim(true);
      const res = await submitPortalPaymentClaimAction({
        invoiceId: financials.invoiceId || null,
        bookingId: activeBooking?.id || null,
        amountInr: amt,
        paymentMethod: portalClaimMethod,
        utrReference: portalClaimUtr.trim(),
        payerNote: portalClaimNote.trim() || null,
      });
      if (res.success && res.data) {
        setLocalPortalClaims((prev) => [
          {
            claimNumber: res.data!.claimNumber,
            amountPaise: res.data!.amountPaise,
            paymentMethod: portalClaimMethod,
            status: res.data!.status,
            submittedAt: res.data!.submittedAt,
            rejectionReason: null,
          },
          ...prev,
        ]);
        setPortalClaimUtr('');
        setPortalClaimNote('');
        setUtrModalOpen(false);
        toast.success(`Payment claim ${res.data.claimNumber} submitted for verification!`);
        router.refresh();
      } else {
        toast.error(res.error || 'Could not submit payment UTR.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error submitting payment reference.');
    } finally {
      setIsSubmittingPortalClaim(false);
    }
  };

  const visibleSelections = useMemo(
    () => filterClientVisibleBoards(selections),
    [selections]
  );

  const actionCenterCta = useMemo(
    () => resolveActionCenterCta(activeBooking?.journeyStatus, visibleSelections),
    [activeBooking?.journeyStatus, visibleSelections]
  );

  // Clean WhatsApp number
  const cleanPhone = (tenant.phone || '').replace(/[^0-9]/g, '');
  const whatsAppUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
        `Hi ${tenant.name}, I am contacting you regarding my booking ${activeBooking?.bookingNumber || ''} (${customer.firstName} ${customer.lastName}).`
      )}`
    : null;

  // Financial progress percentage
  const paidPercent =
    financials.totalAmount > 0
      ? Math.min(100, Math.round((financials.paidAmount / financials.totalAmount) * 100))
      : 100;

  // Calculate days remaining to event
  let daysToEvent: number | null = null;
  if (activeBooking?.startDate) {
    const eventTime = new Date(activeBooking.startDate).getTime();
    const nowTime = new Date().getTime();
    const diffDays = Math.ceil((eventTime - nowTime) / (1000 * 60 * 60 * 24));
    daysToEvent = diffDays;
  }

  return (
    <div className="space-y-8 pb-12">
      {/* 1. Header Section */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Welcome, {customer.firstName} {customer.lastName}
            </h1>
            <Badge variant="secondary" className="text-xs font-semibold px-2 py-0.5 rounded-full">
              Client Portal
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Tracking your photography & cinema journey with{' '}
            <span className="font-semibold text-foreground">{tenant.name}</span>
          </p>
        </div>

        {/* Multi-booking switcher if customer has multiple events */}
        {allBookings.length > 1 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Active Event:</span>
            <select
              value={selectedBookingId}
              onChange={(e) => setSelectedBookingId(e.target.value)}
              className="text-xs font-medium rounded-lg border border-border bg-background px-3 py-1.5 focus:outline-hidden focus:ring-2 focus:ring-primary"
            >
              {allBookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.bookingNumber})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* 2. Main Section: Dynamic Journey Tracker */}
      {activeBooking ? (
        <section aria-label="Event Progress">
          <JourneyTracker
            status={activeBooking.journeyStatus}
            bookingTitle={activeBooking.title}
            eventDate={activeBooking.startDate ? formatDate(activeBooking.startDate, 'MMMM dd, yyyy') : null}
            location={activeBooking.location}
          />
        </section>
      ) : (
        <div className="p-8 text-center rounded-2xl border border-dashed border-border bg-card/40 space-y-3">
          <Calendar className="w-10 h-10 text-muted-foreground mx-auto" />
          <h3 className="text-lg font-semibold">No Active Bookings Yet</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Your studio coordinator is preparing your project. Once confirmed, your complete event journey
            and milestones will appear here.
          </p>
        </div>
      )}

      {/* 3. Action Grid (3 Cards: Action Center, Financials, Studio Contact) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6" aria-label="Dashboard Overview">
        {/* Card 1: Action Center */}
        <Card className="flex flex-col justify-between border-border/80 shadow-xs relative overflow-hidden group">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary to-primary/40" />
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Action Center
              </span>
              {activeBooking?.journeyStatus === 'SELECTION_PENDING' ? (
                <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 text-[11px]">
                  Action Needed
                </Badge>
              ) : activeBooking?.journeyStatus === 'DELIVERED' ? (
                <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-[11px]">
                  Ready
                </Badge>
              ) : (
                <Badge variant="outline" className="text-[11px]">
                  On Track
                </Badge>
              )}
            </div>
            <CardTitle className="text-lg font-bold text-foreground mt-1">
              {activeBooking?.journeyStatus === 'SELECTION_PENDING'
                ? 'Select Your Photos'
                : activeBooking?.journeyStatus === 'EDITING_IN_PROGRESS'
                ? 'Editing in Production'
                : activeBooking?.journeyStatus === 'ALBUM_PRINTING'
                ? 'Album Printing & Binding'
                : activeBooking?.journeyStatus === 'DELIVERED'
                ? 'Media Delivered'
                : activeBooking?.journeyStatus === 'SHOOT_COMPLETED'
                ? 'Shoot Wrap & Ingestion'
                : 'Shoot Countdown'}
            </CardTitle>
            <CardDescription className="text-xs leading-relaxed">
              {activeBooking?.journeyStatus === 'SELECTION_PENDING'
                ? 'Your raw photo gallery is live! Please curate and finalize your favorite photos for print.'
                : activeBooking?.journeyStatus === 'EDITING_IN_PROGRESS'
                ? 'Our master editors are color-grading and retouching your chosen photos.'
                : activeBooking?.journeyStatus === 'ALBUM_PRINTING'
                ? 'Your handcrafted album has been sent to our master print lab.'
                : activeBooking?.journeyStatus === 'DELIVERED'
                ? 'All curated photos, highlight reels, and album deliverables are ready for online viewing and download.'
                : activeBooking?.journeyStatus === 'SHOOT_COMPLETED'
                ? 'Our digital technician has backed up your media. Curation gallery will be available shortly.'
                : daysToEvent !== null && daysToEvent > 0
                ? `${daysToEvent} days until your shoot begins! Our team is preparing equipment and shot lists.`
                : 'Your booking dates are secured. We are ready to capture your special moments.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 pb-3">
            {activeBooking?.journeyStatus === 'SELECTION_PENDING' && actionCenterCta ? (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 text-xs space-y-1">
                <div className="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  {visibleSelections.find((b) => b.id === actionCenterCta.boardId)?.title ||
                    activeBooking.activeSelectionTitle ||
                    'Photo Selection Board'}
                </div>
                <p className="text-amber-800/80 dark:text-amber-300/80">
                  Select your favorites so we can commence album layout and color grading.
                </p>
              </div>
            ) : activeBooking?.journeyStatus === 'DELIVERED' ? (
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>All delivered galleries are ready for online viewing and high-resolution download.</span>
              </div>
            ) : activeBooking?.journeyStatus === 'BOOKED' && daysToEvent !== null && daysToEvent > 0 ? (
              <div className="rounded-lg bg-primary/5 border border-primary/15 p-3 text-center">
                <div className="text-3xl font-extrabold text-primary">{daysToEvent}</div>
                <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                  Days Remaining
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-muted/50 border border-border/60 p-3 text-xs space-y-1">
                <div className="font-semibold text-foreground flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span>
                    {visibleSelections.length > 0 ? 'Gallery Available Below' : 'Crew & Timeline Synced'}
                  </span>
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  {visibleSelections.length > 0
                    ? 'Your published studio gallery is ready for viewing below.'
                    : 'Your photo galleries will unlock here automatically once your studio publishes them.'}
                </p>
              </div>
            )}
          </CardContent>

          <CardFooter className="pt-2">
            {actionCenterCta ? (
              <Link
                href={actionCenterCta.href}
                className={cn(
                  buttonVariants({
                    variant: actionCenterCta.variant === 'outline' ? 'outline' : 'default',
                  }),
                  'w-full gap-2 text-xs font-semibold shadow-xs',
                  actionCenterCta.variant === 'emerald'
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : ''
                )}
              >
                {actionCenterCta.galleryMode === 'DELIVERY' ? (
                  <Download className="w-4 h-4" />
                ) : (
                  <ImageIcon className="w-4 h-4" />
                )}
                <span>{actionCenterCta.label}</span>
                <ArrowRight className="w-4 h-4 ml-auto" />
              </Link>
            ) : (
              <a
                href="#studio-contact"
                className={cn(buttonVariants({ variant: 'secondary' }), 'w-full gap-2 text-xs font-semibold')}
              >
                <MessageSquare className="w-4 h-4" />
                <span>Message Studio</span>
              </a>
            )}
          </CardFooter>
        </Card>

        {/* Card 2: Financials */}
        <Card className="flex flex-col justify-between border-border/80 shadow-xs relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 to-emerald-500/40" />
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Payment Summary
              </span>
              <Badge
                variant="outline"
                className={cn(
                  'text-[11px] font-semibold',
                  financials.pendingDue === 0
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                )}
              >
                {financials.pendingDue === 0 ? 'Fully Paid' : 'Payment Pending'}
              </Badge>
            </div>
            <CardTitle className="text-2xl font-extrabold text-foreground mt-1">
              {formatMoney(financials.totalAmount, financials.currency)}
            </CardTitle>
            <CardDescription className="text-xs">
              {financials.invoiceNumber ? `Invoice #${financials.invoiceNumber}` : 'Total Event Investment'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 pb-3">
            {/* Payment Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium">
                <span className="text-muted-foreground">Paid: {formatMoney(financials.paidAmount, financials.currency)}</span>
                <span className="font-semibold text-foreground">{paidPercent}%</span>
              </div>
              <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${paidPercent}%` }}
                />
              </div>
            </div>

            {/* Breakdown row */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-2.5 rounded-lg bg-muted/50 border border-border/60">
                <div className="text-[11px] text-muted-foreground">Amount Paid</div>
                <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {formatMoney(financials.paidAmount, financials.currency)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-muted/50 border border-border/60">
                <div className="text-[11px] text-muted-foreground">Pending Balance</div>
                <div
                  className={cn(
                    'text-sm font-bold',
                    financials.pendingDue > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'
                  )}
                >
                  {formatMoney(financials.pendingDue, financials.currency)}
                </div>
              </div>
            </div>

            {financials.pendingDue > 0 &&
              financials.clientOnlinePayments?.canPayOnlineRazorpay &&
              (financials.invoiceId || activeBooking?.id) && (
                <div className="p-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      Instant Verified Payment
                    </span>
                    {financials.clientOnlinePayments.razorpayMode === 'TEST' && (
                      <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300">
                        TEST MODE
                      </Badge>
                    )}
                  </div>
                  {financials.clientOnlinePayments.feeNote && (
                    <p className="text-[11px] text-muted-foreground">
                      {financials.clientOnlinePayments.feeNote}
                    </p>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={handlePortalRazorpayPay}
                    disabled={isStartingPortalRazorpay}
                    className="w-full h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs gap-1.5"
                  >
                    {isStartingPortalRazorpay ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5" />
                    )}
                    <span>
                      Pay {formatMoney(financials.pendingDue, financials.currency)} Securely Online (UPI / Card / NetBanking)
                    </span>
                  </Button>
                </div>
              )}

            {financials.pendingDue > 0 &&
              hasPaymentDetails(tenant.bankDetails) &&
              normalizePaymentDetails(tenant.bankDetails).showOnClientPortal && (
                <StudioPaymentDetailsCard
                  bankDetails={tenant.bankDetails}
                  studioName={tenant.name}
                  amount={financials.pendingDue}
                  amountLabel="Pending Balance"
                  referenceNote={financials.invoiceNumber || activeBooking?.bookingNumber}
                  visibilityContext="portal"
                  compact
                />
              )}

            {financials.pendingDue > 0 && (financials.invoiceId || activeBooking?.id) && (
              <div className="pt-1 flex flex-col gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setPortalClaimAmount(String(financials.pendingDue));
                    setUtrModalOpen(true);
                  }}
                  className="w-full h-8 text-xs font-semibold gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Submit Payment UTR / Reference</span>
                </Button>
              </div>
            )}

            {localPortalClaims.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {localPortalClaims.slice(0, 3).map((c) => (
                  <div
                    key={c.claimNumber}
                    className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold">{c.claimNumber}</span>
                      <span className="text-muted-foreground ml-1.5">
                        {formatMoney(c.amountPaise / 100, financials.currency)} ({c.paymentMethod})
                      </span>
                      {c.status === 'REJECTED' && c.rejectionReason && (
                        <p className="text-[10px] text-rose-600 dark:text-rose-400 truncate">
                          {c.rejectionReason}
                        </p>
                      )}
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] shrink-0',
                        c.status === 'APPROVED'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : c.status === 'REJECTED'
                          ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
                          : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                      )}
                    >
                      {c.status === 'AWAITING_VERIFICATION' ? 'Awaiting Verification' : c.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>

          <CardFooter className="pt-2">
            <div className="w-full text-center text-xs text-muted-foreground border-t border-border/60 pt-2.5 flex items-center justify-center gap-1">
              <CreditCard className="w-3.5 h-3.5 text-muted-foreground" />
              <span>
                {financials.pendingDue > 0
                  ? hasPaymentDetails(tenant.bankDetails) &&
                    normalizePaymentDetails(tenant.bankDetails).showOnClientPortal
                    ? 'Pay via UPI / Bank Transfer above & share screenshot'
                    : 'Contact studio for UPI / Bank Transfer'
                  : 'All scheduled installments cleared'}
              </span>
            </div>
          </CardFooter>
        </Card>

        {/* Card 3: Studio Contact */}
        <Card id="studio-contact" className="flex flex-col justify-between border-border/80 shadow-xs relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-500 to-blue-500/40" />
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Studio Concierge
              </span>
              <Badge variant="outline" className="text-[11px]">
                Support
              </Badge>
            </div>
            <CardTitle className="text-lg font-bold text-foreground mt-1 line-clamp-1">
              {tenant.name}
            </CardTitle>
            <CardDescription className="text-xs line-clamp-2">
              {tenant.bio || 'Your dedicated photography and creative production crew.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 pb-3 text-xs">
            {tenant.phone && (
              <a
                href={`tel:${tenant.phone}`}
                className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-muted/60 transition-colors text-foreground"
              >
                <Phone className="w-4 h-4 text-primary shrink-0" />
                <span className="font-medium">{tenant.phone}</span>
              </a>
            )}

            {tenant.email && (
              <a
                href={`mailto:${tenant.email}`}
                className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-muted/60 transition-colors text-foreground"
              >
                <Mail className="w-4 h-4 text-primary shrink-0" />
                <span className="truncate">{tenant.email}</span>
              </a>
            )}

            {(tenant.city || tenant.address) && (
              <div className="flex items-center gap-2.5 p-2 text-muted-foreground">
                <MapPin className="w-4 h-4 text-primary shrink-0" />
                <span className="line-clamp-1">
                  {[tenant.address, tenant.city, tenant.state].filter(Boolean).join(', ')}
                </span>
              </div>
            )}
          </CardContent>

          <CardFooter className="pt-2 flex flex-col gap-2">
            {whatsAppUrl ? (
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: 'default' }),
                  'w-full gap-2 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                )}
              >
                <MessageSquare className="w-4 h-4" />
                Chat on WhatsApp
              </a>
            ) : tenant.phone ? (
              <a
                href={`tel:${tenant.phone}`}
                className={cn(buttonVariants({ variant: 'outline' }), 'w-full gap-2 font-semibold')}
              >
                <Phone className="w-4 h-4" />
                Call Studio Team
              </a>
            ) : (
              <a
                href={`mailto:${tenant.email}`}
                className={cn(buttonVariants({ variant: 'outline' }), 'w-full gap-2 font-semibold')}
              >
                <Mail className="w-4 h-4" />
                Email Studio
              </a>
            )}
          </CardFooter>
        </Card>
      </section>

      {/* 4. Photo Selection & Deliverables */}
      <section className="space-y-4" aria-label="Photo Selection & Deliverables">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-xl font-bold tracking-tight text-foreground">
                Photo Selection & Deliverables
              </h3>
              <Badge variant="secondary" className="font-semibold text-xs px-2.5 py-0.5">
                {visibleSelections.length} {visibleSelections.length === 1 ? 'Gallery' : 'Galleries'}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Access your curated event galleries, proof favorite shots, or download high-resolution master copies.
            </p>
          </div>
        </div>

        {visibleSelections.length === 0 ? (
          <Card className="border-dashed border-border/80 bg-card/40 p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
              <ImageIcon className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-semibold text-foreground">Your Galleries Will Appear Here</h4>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Your galleries will appear here once photos are ready. As soon as your studio uploads proofing
                shots or high-resolution soft copies, you can view and download them here.
              </p>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleSelections.map((sel) => {
              const isDelivery = sel.galleryMode === 'DELIVERY';
              const statusBadge = getClientBoardStatusLabel(sel);
              const accessModeLabel = getClientBoardAccessModeLabel(sel);
              const canClientDownload = sel.allowDownloads !== false;
              const statusBadgeClass =
                statusBadge.tone === 'emerald'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : statusBadge.tone === 'primary'
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : statusBadge.tone === 'amber'
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : '';
              return (
                <Card
                  key={sel.id}
                  className="flex flex-col justify-between border-border/80 hover:border-primary/50 transition-all duration-200 shadow-xs hover:shadow-md bg-card/80 backdrop-blur-xs relative overflow-hidden group"
                >
                  {/* Top accent bar: emerald for DELIVERY vault, indigo/primary for SELECTION proofing */}
                  <div
                    className={cn(
                      'absolute top-0 left-0 right-0 h-1 transition-all',
                      isDelivery
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                        : 'bg-gradient-to-r from-primary to-indigo-400'
                    )}
                  />

                  <CardHeader className="pb-3 pt-5">
                    <div className="flex items-center justify-between gap-2">
                      {isDelivery ? (
                        <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-[11px] font-semibold flex items-center gap-1 px-2 py-0.5">
                          <Download className="w-3 h-3" />
                          Soft Copy Vault
                        </Badge>
                      ) : (
                        <Badge className="bg-primary/15 text-primary border-primary/30 text-[11px] font-semibold flex items-center gap-1 px-2 py-0.5">
                          <Sparkles className="w-3 h-3" />
                          Photo Selection
                        </Badge>
                      )}

                      <Badge variant="outline" className={cn('text-[10px] font-semibold', statusBadgeClass)}>
                        {statusBadge.label}
                      </Badge>
                    </div>

                    <CardTitle className="text-base font-bold text-foreground mt-2 line-clamp-1 group-hover:text-primary transition-colors">
                      {sel.title}
                    </CardTitle>

                    {(sel.eventBookingTitle || sel.eventBookingNumber) && (
                      <CardDescription className="text-xs text-muted-foreground line-clamp-1">
                        Linked to {sel.eventBookingTitle || sel.eventBookingNumber}
                      </CardDescription>
                    )}
                  </CardHeader>

                  <CardContent className="space-y-3 pb-4 text-xs">
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-muted/40 border border-border/50 text-xs">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                          Total Photos
                        </span>
                        <span className="text-sm font-semibold text-foreground">
                          {sel.itemCount} Images
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                          Access Mode
                        </span>
                        <span className="text-sm font-semibold text-foreground flex items-center gap-1">
                          {isDelivery ? (
                            <>
                              <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span>{accessModeLabel}</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                              <span>{accessModeLabel}</span>
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    {sel.expiresAt && (
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Available until {formatDate(sel.expiresAt, 'MMM dd, yyyy')}</span>
                      </div>
                    )}
                  </CardContent>

                  <CardFooter className="pt-2">
                    <Link
                      href={`/gallery/selection/${sel.id}`}
                      className={cn(
                        buttonVariants({
                          variant: 'default',
                          size: 'sm',
                        }),
                        'w-full font-semibold gap-2 shadow-xs group-hover:shadow-sm transition-all',
                        isDelivery
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-primary hover:bg-primary/90 text-primary-foreground'
                      )}
                    >
                      {isDelivery ? (
                        <>
                          <Download className="w-4 h-4" />
                          {canClientDownload ? 'Download Soft Copies' : 'View Deliverables Vault'}
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          Open Selection Gallery
                        </>
                      )}
                      <ArrowRight className="w-4 h-4 ml-auto" />
                    </Link>
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        )}

        {/* Digital Albums Sub-Section */}
        {albums.length > 0 && (
          <div className="pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-primary" />
                Digital Album Proofs
              </h4>
              <Badge variant="outline" className="text-xs">
                {albums.length} {albums.length === 1 ? 'Album' : 'Albums'}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {albums.map((alb) => (
                <div
                  key={alb.id}
                  className="p-4 rounded-xl border border-border/80 bg-card/60 shadow-xs flex flex-col justify-between gap-3 group hover:border-primary/40 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <BookOpen className="w-3.5 h-3.5 text-primary" />
                        Digital Album
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {alb.status.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <h4 className="font-bold text-sm text-foreground line-clamp-1">{alb.title}</h4>
                    <p className="text-xs text-muted-foreground">
                      {alb.totalSheets ? `${alb.totalSheets} designed sheets` : 'In proofing'}
                    </p>
                  </div>

                  <div className="text-xs text-muted-foreground py-1 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Proof layout synchronized</span>
                  </div>

                  <Link
                    href={data.accessCode ? `/portal/${data.accessCode}/album/${alb.id}` : '#'}
                    className={cn(buttonVariants({ variant: 'default' }), 'w-full gap-2 text-xs font-semibold mt-1 shadow-2xs')}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Open e-Album Flipbook</span>
                    <ArrowRight className="w-3.5 h-3.5 ml-auto" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 5. Video Deliverables & Creative Review */}
      {videoTasks.length > 0 && (
        <section aria-label="Cinematography & Video Reviews">
          <ClientVideoDeliverablesView
            videoTasks={videoTasks}
            studioName={tenant.name}
          />
        </section>
      )}

      {/* 6. Sub-Events Schedule (If available) */}
      {activeBooking?.subEvents && activeBooking.subEvents.length > 0 && (
        <section className="space-y-4" aria-label="Event Itinerary">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold tracking-tight text-foreground">Event Schedule</h3>
              <p className="text-xs text-muted-foreground">
                Shooting itinerary and coverage timeline for this booking.
              </p>
            </div>
            <Badge variant="outline" className="text-xs font-normal">
              {activeBooking.subEvents.length} Functions
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeBooking.subEvents.map((sub, idx) => {
              const callDisplay = formatTimeDisplay(sub.startTime) || sub.startTime;
              const packUpDisplay = formatTimeDisplay(sub.endTime);
              const muhuratDisplay = formatTimeDisplay(sub.eventStartTime);
              const mapsUrl = buildGoogleMapsUrl({
                googleMapsUrl: sub.googleMapsUrl,
                venue: sub.location,
                address: sub.venueAddress,
              });

              return (
                <div
                  key={sub.id}
                  className="p-4 rounded-xl border border-border/80 bg-card/60 shadow-xs space-y-2.5 relative overflow-hidden flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-sm text-foreground line-clamp-1">
                        {sub.name}
                      </span>
                      <span className="text-[10px] uppercase font-bold text-muted-foreground px-1.5 py-0.5 rounded-sm bg-muted shrink-0">
                        #{idx + 1}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>{formatDate(sub.eventDate, 'EEEE, MMMM dd, yyyy')}</span>
                      </div>

                      {muhuratDisplay && (
                        <div className="flex items-center gap-1.5 text-foreground font-medium">
                          <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Event / Muhurat: {muhuratDisplay}</span>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>
                          Team Arrival: {callDisplay}
                          {packUpDisplay ? ` – ${packUpDisplay}` : ''}
                        </span>
                      </div>

                      {sub.location || sub.venueAddress ? (
                        <div className="flex items-start gap-1.5 pt-0.5">
                          <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            {sub.location && (
                              <p className="font-medium text-foreground line-clamp-1">{sub.location}</p>
                            )}
                            {sub.venueAddress && (
                              <p className="text-[11px] text-muted-foreground line-clamp-2">
                                {sub.venueAddress}
                              </p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-muted-foreground/80 italic pt-0.5">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>Venue details will be updated soon</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {mapsUrl && (
                    <div className="pt-2 border-t border-border/60">
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open in Google Maps</span>
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Submit Payment UTR Modal */}
      <Dialog open={utrModalOpen} onOpenChange={setUtrModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-primary" />
              <span>Submit Payment UTR / Reference</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Enter your UPI UTR or bank transfer reference after completing payment to{' '}
              <strong>{tenant.name}</strong>.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePortalClaimSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="portalClaimAmount" className="text-xs font-semibold">
                  Amount Paid (₹) *
                </Label>
                <Input
                  id="portalClaimAmount"
                  type="number"
                  step="0.01"
                  min="1"
                  value={portalClaimAmount}
                  onChange={(e) => setPortalClaimAmount(e.target.value)}
                  className="h-9 text-xs font-mono"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="portalClaimMethod" className="text-xs font-semibold">
                  Method *
                </Label>
                <select
                  id="portalClaimMethod"
                  value={portalClaimMethod}
                  onChange={(e) => setPortalClaimMethod(e.target.value as ClaimPaymentMethod)}
                  className="w-full h-9 px-2.5 rounded-md border bg-background text-foreground text-xs"
                >
                  {CLAIM_PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m === 'BANK_TRANSFER' ? 'Bank Transfer' : m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="portalClaimUtr" className="text-xs font-semibold">
                UPI UTR / Bank Transaction Reference *
              </Label>
              <Input
                id="portalClaimUtr"
                value={portalClaimUtr}
                onChange={(e) => setPortalClaimUtr(e.target.value.toUpperCase())}
                placeholder="e.g. 401234567890"
                className="h-9 text-xs font-mono uppercase"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="portalClaimNote" className="text-xs font-semibold">
                Notes (Optional)
              </Label>
              <Input
                id="portalClaimNote"
                value={portalClaimNote}
                onChange={(e) => setPortalClaimNote(e.target.value)}
                placeholder="e.g. Installment paid via GPay"
                className="h-9 text-xs"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setUtrModalOpen(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmittingPortalClaim}
                className="text-xs font-semibold"
              >
                {isSubmittingPortalClaim ? 'Submitting...' : 'Submit for Verification'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

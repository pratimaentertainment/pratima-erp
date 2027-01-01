'use client';

import * as React from 'react';
import Image from 'next/image';
import QRCode from 'react-qr-code';
import { toast } from 'sonner';
import {
  Camera,
  CheckCircle2,
  CreditCard,
  Download,
  IndianRupee,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlock,
  AlertCircle,
  Clock,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { GuestMatchGalleryPayload } from '@/services/ai/face-search-media.service';
import { buildUpiPayUri } from '@/lib/validations/payment-details.schema';

interface GuestMatchGalleryClientProps {
  matchToken: string;
  initialPayload: GuestMatchGalleryPayload;
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-framiq-rzp="1"]') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }

  const script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.async = true;
  script.setAttribute('data-framiq-rzp', '1');
  script.onload = () => resolve(true);
  script.onerror = () => resolve(false);
  document.body.appendChild(script);
});
}

function compressSelfieToJpegDataUrl(
  file: File,
  maxDimension = 1280,
  quality = 0.85
): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (!width || !height) {
          reject(new Error('Could not read selfie image dimensions.'));
          return;
        }
        if (width >= height && width > maxDimension) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else if (height > width && height > maxDimension) {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable on this browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 1_200_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        }
        resolve(dataUrl);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unsupported or unreadable selfie image file.'));
    };
    img.src = objectUrl;
  });
}

export function GuestMatchGalleryClient({
  matchToken,
  initialPayload,
}: GuestMatchGalleryClientProps) {
  const [payload, setPayload] = React.useState<GuestMatchGalleryPayload>(initialPayload);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [isSearching, setIsSearching] = React.useState(false);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [statusNotice, setStatusNotice] = React.useState<string | null>(null);
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);
  const [selfieDataUrl, setSelfieDataUrl] = React.useState<string | null>(null);
  const [isCompressingSelfie, setIsCompressingSelfie] = React.useState(false);
  const cameraInputRef = React.useRef<HTMLInputElement | null>(null);
  const galleryFileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Payment modals & state
  const [isProcessingRazorpay, setIsProcessingRazorpay] = React.useState(false);
  const [showManualUpiModal, setShowManualUpiModal] = React.useState(false);
  const [utrInput, setUtrInput] = React.useState('');
  const [buyerEmailInput, setBuyerEmailInput] = React.useState('');
  const [isSubmittingUpi, setIsSubmittingUpi] = React.useState(false);
  const [latestOrderTokens, setLatestOrderTokens] = React.useState<Record<string, string>>({});

  const { studio, guest, checkout, photos, orders } = payload;

  const lockedPhotos = React.useMemo(
    () => photos.filter((p) => !p.isUnlocked),
    [photos]
  );

  const selectedLockedIds = React.useMemo(
    () => lockedPhotos.filter((p) => selectedIds.has(p.photoId)).map((p) => p.photoId),
    [lockedPhotos, selectedIds]
  );

  const selectedTotalPaise = selectedLockedIds.length * (checkout.defaultPhotoPricePaise || 0);
  const selectedTotalRupees = (selectedTotalPaise / 100).toLocaleString('en-IN');
  const unitPriceRupees = ((checkout.defaultPhotoPricePaise || 0) / 100).toLocaleString('en-IN');

  const refreshGallery = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch(
        `/api/guest/matches/gallery?token=${encodeURIComponent(matchToken)}`,
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setPayload(data);
        setSelectedIds((prev) => {
          const stillLocked = new Set(
            (data.photos || []).filter((p: any) => !p.isUnlocked).map((p: any) => p.photoId)
          );
          return new Set(Array.from(prev).filter((id) => stillLocked.has(id)));
        });
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSelfieSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCompressingSelfie(true);
    setStatusNotice(null);
    try {
      const jpegDataUrl = await compressSelfieToJpegDataUrl(file, 1280, 0.85);
      setSelfieDataUrl(jpegDataUrl);
      toast.success('Selfie ready! Tap "Find My Photos" to scan.');
    } catch (err: any) {
      toast.error(err?.message || 'Unable to prepare selfie photo.');
    } finally {
      setIsCompressingSelfie(false);
    }
  };

  const handleFindMyPhotos = async () => {
    if (!selfieDataUrl && !guest.hasSelfie) {
      toast.error('Please take or upload a clear selfie first.');
      return;
    }
    setIsSearching(true);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/guest/matches/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchToken,
          ...(selfieDataUrl ? { selfieDataUrl } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        const msg = data?.error || 'Could not run face lookup right now.';
        setStatusNotice(msg);
        toast.error(msg);
        return;
      }

      await refreshGallery();
      if (data.matchedCount > 0) {
        toast.success(`Found ${data.matchedCount} matched photo(s) for you!`);
      } else {
        setStatusNotice(
          'No matching faces found in this indexed collection yet. Try another clear front-facing selfie or check again later.'
        );
      }
    } finally {
      setIsSearching(false);
    }
  };

  const toggleSelectPhoto = (photoId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }
      return next;
    });
  };

  const handleSelectAllLocked = () => {
    if (selectedLockedIds.length === lockedPhotos.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(lockedPhotos.map((p) => p.photoId)));
    }
  };

  const handleRazorpayCheckout = async () => {
    if (selectedLockedIds.length === 0) {
      toast.error('Please select at least one locked photo to unlock.');
      return;
    }
    setIsProcessingRazorpay(true);
    try {
      const scriptLoaded = await loadRazorpayCheckoutScript();
      if (!scriptLoaded || !(window as any).Razorpay) {
        toast.error('Unable to load Razorpay Checkout. Please check your internet connection.');
        return;
      }

      const orderRes = await fetch('/api/guest/payments/razorpay/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: studio.tenantId,
          guestLeadId: guest.guestLeadId,
          buyerName: guest.guestName,
          buyerPhone: guest.whatsappNumber,
          buyerEmail: buyerEmailInput.trim() || undefined,
          itemRefs: selectedLockedIds,
          eventBookingId: guest.eventBookingId || null,
          selectionId: guest.selectionId || null,
        }),
      });

      const orderData = await orderRes.json().catch(() => null);
      if (!orderRes.ok || !orderData?.success) {
        toast.error(orderData?.error || 'Could not initiate studio Razorpay order.');
        return;
      }

      const RazorpayCtor = (window as any).Razorpay;
      const rzp = new RazorpayCtor({
        key: orderData.razorpayKeyId,
        amount: orderData.amountPaise,
        currency: orderData.currency || 'INR',
        name: studio.name,
        description: `Unlock ${selectedLockedIds.length} event photo(s)`,
        order_id: orderData.razorpayOrderId,
        prefill: {
          name: guest.guestName,
          contact: `+${guest.whatsappNumber}`,
          ...(buyerEmailInput.trim() ? { email: buyerEmailInput.trim() } : {}),
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await fetch('/api/guest/payments/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tenantId: studio.tenantId,
                guestLeadId: guest.guestLeadId,
                orderId: orderData.orderId,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });

            const verifyData = await verifyRes.json().catch(() => null);
            if (!verifyRes.ok || !verifyData?.success) {
              // Webhook-first race check: refresh gallery cleanly to verify PAID state
              await refreshGallery();
              toast.error(
                verifyData?.error || 'Payment verification pending. Refreshing your gallery...'
              );
              return;
            }

            if (verifyData.downloadToken && orderData.orderId) {
              setLatestOrderTokens((prev) => ({
                ...prev,
                [orderData.orderId]: verifyData.downloadToken,
              }));
            }

            toast.success(
              verifyData.alreadyPaid
                ? 'Payment already confirmed! Selected photos unlocked.'
                : 'Payment verified! Your selected photos are now unlocked.'
            );
            setSelectedIds(new Set());
            await refreshGallery();
          } catch {
            await refreshGallery();
            toast.error('Network check after payment — gallery refreshed.');
          }
        },
        theme: { color: '#4f46e5' },
      });

      rzp.on('payment.failed', (resp: any) => {
        toast.error(resp?.error?.description || 'Razorpay checkout failed or cancelled.');
      });
      rzp.open();
    } finally {
      setIsProcessingRazorpay(false);
    }
  };

  const handleManualUpiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedLockedIds.length === 0) return;

    const cleanUtr = utrInput.trim();
    if (cleanUtr.length < 8) {
      toast.error('Please enter your 8-22 character UPI UTR / Transaction Reference ID.');
      return;
    }

    setIsSubmittingUpi(true);
    try {
      const res = await fetch('/api/guest/payments/manual-upi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: studio.tenantId,
          guestLeadId: guest.guestLeadId,
          buyerName: guest.guestName,
          buyerPhone: guest.whatsappNumber,
          buyerEmail: buyerEmailInput.trim() || undefined,
          itemRefs: selectedLockedIds,
          upiUtrNumber: cleanUtr,
          eventBookingId: guest.eventBookingId || null,
          selectionId: guest.selectionId || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        toast.error(data?.error || 'Failed to submit manual UPI payment.');
        return;
      }

      toast.success(
        `Order ${data.orderNumber} submitted! Photos will unlock once the studio verifies your UTR.`
      );
      setShowManualUpiModal(false);
      setUtrInput('');
      setSelectedIds(new Set());
      await refreshGallery();
    } finally {
      setIsSubmittingUpi(false);
    }
  };

  const handleDownloadPhoto = async (
    photoId: string,
    variant: 'watermarked' | 'original',
    paidOrderId: string | null
  ) => {
    setDownloadingId(`${photoId}:${variant}`);
    try {
      const res = await fetch('/api/guest/matches/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchToken,
          photoId,
          variant,
          orderId: paidOrderId || undefined,
          orderAccessToken: paidOrderId ? latestOrderTokens[paidOrderId] || undefined : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.downloadUrl) {
        const msg = data?.error || 'Unable to prepare download.';
        if (data?.code === 'GATEWAY_REQUIRED') {
          setStatusNotice(msg);
        }
        toast.error(msg);
        return;
      }

      const anchor = document.createElement('a');
      anchor.href = data.downloadUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.download = data.fileName || 'photo.jpg';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      if (variant !== 'watermarked') {
        await refreshGallery();
      }
    } finally {
      setDownloadingId(null);
    }
  };

  const dynamicUpiUri =
    checkout.studioUpiId && selectedTotalPaise > 0
      ? buildUpiPayUri({
          upiId: checkout.studioUpiId,
          payeeName: studio.name,
          amount: selectedTotalPaise / 100,
          note: `${selectedLockedIds.length} Event Photos`,
        })
      : null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-muted/40 via-background to-background pb-24">
      <div className="max-w-5xl mx-auto px-4 py-6 sm:py-10 space-y-6">
        {/* Studio + Guest Header */}
        <Card className="border-border/70 shadow-sm">
          <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {studio.logoUrl ? (
                <div className="relative w-12 h-12 rounded-xl overflow-hidden border bg-card shrink-0">
                  <Image src={studio.logoUrl} alt={studio.name} fill className="object-contain p-1" />
                </div>
              ) : (
                <div className="w-12 h-12 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-black text-lg shrink-0">
                  {studio.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight">{studio.name}</h1>
                  <Badge variant="outline" className="text-[10px] gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-600" />
                    <span>Personal Match Gallery</span>
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Hi <strong className="text-foreground">{guest.guestName}</strong>
                  {guest.selectionTitle ? ` • ${guest.selectionTitle}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={refreshGallery}
                disabled={isRefreshing}
                className="gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleFindMyPhotos}
                disabled={isSearching || isCompressingSelfie || (!selfieDataUrl && !guest.hasSelfie)}
                className="gap-1.5 font-semibold"
              >
                {isSearching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{photos.length > 0 ? 'Re-Scan My Photos' : 'Find My Photos'}</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* On-Demand Selfie Capture / Upload Card (Zero DB Selfie Persistence) */}
        <Card className="border-primary/20 shadow-2xs">
          <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="user"
              onChange={handleSelfieSelected}
              className="hidden"
            />
            <input
              ref={galleryFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/*"
              onChange={handleSelfieSelected}
              className="hidden"
            />

            <div className="flex items-center gap-3.5">
              {selfieDataUrl ? (
                <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-emerald-500 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selfieDataUrl}
                    alt="Your selfie"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-14 h-14 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Camera className="w-6 h-6" />
                </div>
              )}

              <div className="space-y-0.5">
                <p className="text-sm font-bold">
                  {selfieDataUrl
                    ? 'Selfie Ready — Tap "Find My Photos"'
                    : 'Upload or Take a Selfie to Find Your Photos'}
                </p>
                <p className="text-xs text-muted-foreground">
                  Processed temporarily in memory strictly to match your face — never stored permanently.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isCompressingSelfie || isSearching}
                onClick={() => cameraInputRef.current?.click()}
                className="gap-1.5"
              >
                {isCompressingSelfie ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <span>Take Selfie</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isCompressingSelfie || isSearching}
                onClick={() => galleryFileInputRef.current?.click()}
                className="gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Photo</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Honest Status / State Banners */}
        {payload.galleryState === 'NOT_CONFIGURED' && (
          <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Automatic face matching is not enabled on this server yet. Your registration is saved
              with <strong>{studio.name}</strong>
              {studio.phone ? ` (Contact: ${studio.phone})` : ''}.
            </span>
          </div>
        )}

        {payload.galleryState === 'INDEXING_PENDING' && (
          <div className="p-4 rounded-xl border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2.5">
            <Clock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Your event gallery is still being prepared or indexed by <strong>{studio.name}</strong>.
              Keep this private link handy and tap <strong>Find My Photos</strong> again shortly!
            </span>
          </div>
        )}

        {statusNotice && (
          <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* Matched Photos Summary & Paid Unlock Toolbar */}
        {photos.length > 0 && checkout.guestDeliveryMode === 'PAID_UNLOCK' && lockedPhotos.length > 0 && (
          <Card className="border-primary/25 bg-primary/[0.03]">
            <CardContent className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <IndianRupee className="w-4 h-4 text-primary" />
                  <span>Unlock Clean High-Resolution Photos</span>
                  <Badge variant="secondary" className="text-[11px]">
                    ₹{unitPriceRupees} / photo
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Select the locked photos below to pay directly to {studio.name} and unlock up to{' '}
                  {checkout.maxDownloadsPerOrder} HD downloads per order.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleSelectAllLocked}>
                  {selectedLockedIds.length === lockedPhotos.length
                    ? 'Clear Selection'
                    : `Select All Locked (${lockedPhotos.length})`}
                </Button>

                {checkout.razorpayEnabled && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={selectedLockedIds.length === 0 || isProcessingRazorpay}
                    onClick={handleRazorpayCheckout}
                    className="gap-1.5 font-semibold"
                  >
                    {isProcessingRazorpay ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5" />
                    )}
                    <span>
                      Pay with Razorpay{' '}
                      {selectedLockedIds.length > 0 ? `(₹${selectedTotalRupees})` : ''}
                    </span>
                  </Button>
                )}

                {checkout.manualUpiEnabled && checkout.studioUpiId && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={selectedLockedIds.length === 0}
                    onClick={() => setShowManualUpiModal(true)}
                    className="gap-1.5 font-semibold"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>
                      Pay via Manual UPI{' '}
                      {selectedLockedIds.length > 0 ? `(₹${selectedTotalRupees})` : ''}
                    </span>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Photo Grid (Strictly ONLY this guest's matched photos) */}
        {photos.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {photos.map((photo) => {
              const isSelected = selectedIds.has(photo.photoId);
              const canSelect =
                checkout.guestDeliveryMode === 'PAID_UNLOCK' && !photo.isUnlocked;

              return (
                <Card
                  key={photo.photoId}
                  className={`overflow-hidden transition-all ${
                    isSelected ? 'ring-2 ring-primary border-primary' : 'border-border/70'
                  }`}
                >
                  <div
                    className={`relative aspect-[4/3] bg-muted flex items-center justify-center ${
                      canSelect ? 'cursor-pointer' : ''
                    }`}
                    onClick={() => canSelect && toggleSelectPhoto(photo.photoId)}
                  >
                    {photo.displayUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photo.displayUrl}
                        alt={photo.fileName}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="p-4 text-center text-xs text-muted-foreground space-y-1.5">
                        <Lock className="w-6 h-6 mx-auto opacity-50" />
                        <p>
                          {photo.lockedLegacy
                            ? 'Watermarked preview unavailable — unlock to access photo'
                            : 'Preview unavailable'}
                        </p>
                      </div>
                    )}

                    <div className="absolute top-2 left-2 flex items-center gap-1.5">
                      <Badge className="bg-black/70 text-white border-0 text-[10px] backdrop-blur-xs">
                        {photo.similarity}% match
                      </Badge>
                    </div>

                    <div className="absolute top-2 right-2">
                      {photo.isUnlocked ? (
                        <Badge className="bg-emerald-600 text-white border-0 text-[10px] gap-1">
                          <Unlock className="w-3 h-3" />
                          <span>Unlocked</span>
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px] gap-1">
                          <Lock className="w-3 h-3" />
                          <span>
                            {checkout.guestDeliveryMode === 'FREE_WATERMARKED'
                              ? 'Watermarked Only'
                              : 'Locked'}
                          </span>
                        </Badge>
                      )}
                    </div>
                  </div>

                  <CardContent className="p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium truncate">{photo.fileName}</span>
                      {canSelect && (
                        <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectPhoto(photo.photoId)}
                            className="h-4 w-4 accent-primary"
                          />
                          <span>Select</span>
                        </label>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {photo.hasWatermarkedDownload && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={downloadingId === `${photo.photoId}:watermarked`}
                          onClick={() =>
                            handleDownloadPhoto(photo.photoId, 'watermarked', photo.paidOrderId)
                          }
                          className="h-8 text-xs gap-1.5 flex-1"
                        >
                          {downloadingId === `${photo.photoId}:watermarked` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>Preview Copy</span>
                        </Button>
                      )}

                      {photo.isUnlocked && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={downloadingId === `${photo.photoId}:original`}
                          onClick={() =>
                            handleDownloadPhoto(photo.photoId, 'original', photo.paidOrderId)
                          }
                          className="h-8 text-xs gap-1.5 flex-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          {downloadingId === `${photo.photoId}:original` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>Download HD</span>
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card className="border-dashed">
            <CardContent className="p-10 text-center space-y-3">
              <Camera className="w-10 h-10 mx-auto text-muted-foreground/50" />
              <div className="space-y-1">
                <p className="text-sm font-semibold">Ready to search your event gallery</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Tap <strong>Find My Photos</strong> above to match your selfie against indexed
                  event photos. Only photos where your face is detected will appear here.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Guest Orders Status History */}
        {orders.length > 0 && (
          <Card>
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-primary" />
                <span>Your Unlock Orders</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Direct payments to {studio.name} (strictly scoped to your matched photos).
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y p-0">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold">{order.orderNumber}</div>
                    <div className="text-muted-foreground">
                      {order.itemCount} photo(s) • ₹{(order.amountPaise / 100).toLocaleString('en-IN')}{' '}
                      • {order.paymentMethod}
                      {order.upiUtrNumber ? ` (UTR: ${order.upiUtrNumber})` : ''}
                    </div>
                    {order.rejectionReason && (
                      <div className="text-rose-600 dark:text-rose-400 mt-0.5">
                        Reason: {order.rejectionReason}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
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
                    {order.status === 'PAID' && (
                      <span className="text-[11px] text-muted-foreground">
                        Downloads: {order.downloadCount}/{order.maxDownloads}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Manual UPI Checkout Dialog */}
      <Dialog open={showManualUpiModal} onOpenChange={setShowManualUpiModal}>
        <DialogContent className="max-w-md p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <QrCode className="w-4 h-4 text-primary" />
              <span>Pay via Studio UPI</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Send ₹{selectedTotalRupees} for {selectedLockedIds.length} photo(s) directly to{' '}
              <strong>{studio.name}</strong> and submit your UTR below.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleManualUpiSubmit} className="space-y-4">
            <div className="flex flex-col items-center gap-3 p-4 rounded-xl border bg-muted/20">
              {checkout.studioUpiQrImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={checkout.studioUpiQrImageUrl}
                  alt="Studio UPI QR"
                  className="w-44 h-44 object-contain rounded-lg bg-white p-2 border"
                />
              ) : dynamicUpiUri ? (
                <div className="bg-white p-3 rounded-xl border">
                  <QRCode value={dynamicUpiUri} size={160} level="M" />
                </div>
              ) : null}

              {checkout.studioUpiId && (
                <div className="text-center">
                  <p className="text-[11px] text-muted-foreground">Studio UPI ID</p>
                  <p className="text-xs font-mono font-bold select-all">{checkout.studioUpiId}</p>
                </div>
              )}

              {checkout.studioPaymentInstructions && (
                <p className="text-[11px] text-muted-foreground text-center">
                  {checkout.studioPaymentInstructions}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="guest-utr" className="text-xs font-semibold">
                UPI UTR / Transaction Reference *
              </Label>
              <Input
                id="guest-utr"
                required
                value={utrInput}
                onChange={(e) => setUtrInput(e.target.value)}
                placeholder="e.g. 412345678901"
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="guest-email-opt" className="text-xs font-semibold">
                Email (Optional)
              </Label>
              <Input
                id="guest-email-opt"
                type="email"
                value={buyerEmailInput}
                onChange={(e) => setBuyerEmailInput(e.target.value)}
                placeholder="guest@example.com"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowManualUpiModal(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSubmittingUpi}>
                {isSubmittingUpi ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
                Submit UTR for Verification
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

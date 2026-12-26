'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import {
  User,
  Phone,
  Mail,
  Building,
  MapPin,
  Calendar,
  CreditCard,
  Receipt,
  CheckCircle2,
  AlertCircle,
  FileText,
  Clock,
  ArrowLeft,
  CalendarCheck2,
  Briefcase,
  Eye,
  Printer,
  Copy,
  ExternalLink,
  ShieldCheck,
  TrendingUp,
  Sparkles,
  UploadCloud,
  Image as ImageIcon,
  KeyRound,
  MessageSquare,
  RefreshCw,
  Send,
  Trash2,
  AlertTriangle,
  Check,
  FolderUp,
  Lock,
} from 'lucide-react';
import { generateOrResetPortalPinAction } from '@/actions/portal-auth.actions';
import { purgeSelectionStorageAction } from '@/actions/selection.actions';
import { formatMoney } from '@/lib/currency';
import { toast } from 'sonner';
import {
  buildGoogleMapsUrl,
  formatTimeDisplay,
  hasExplicitMapPin,
} from '@/lib/utils/sub-event-schedule';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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

import { CustomerFinancePanel } from '@/features/finance/components/CustomerFinancePanel';
import { CustomerEventPanel } from '@/features/customers/components/CustomerEventPanel';
import { UniversalUploaderModal } from '@/components/media/universal-uploader-modal';
import { ByosFolderUploader } from '@/components/gallery/byos-folder-uploader';
import { BookingMediaManager } from '@/components/features/crm/bookings/media/booking-media-manager';
import { useTranslation } from '@/providers/i18n-context';

export interface CustomerInvoiceItem {
  id: string;
  invoiceNumber: string;
  issueDate?: string | Date | null;
  dueDate?: string | Date | null;
  grandTotal: number | string;
  paidAmount: number | string;
  status: string;
  payments?: Array<{
    id: string;
    amount: number | string;
    paymentDate: string | Date;
    paymentMethod: string;
    transactionRef?: string | null;
  }>;
  items?: Array<{
    id: string;
    description?: string | null;
    quantity: number;
    unitPrice: number;
    total?: number;
    totalPrice?: number;
    [key: string]: any;
  }>;
  [key: string]: any;
}

export interface CustomerPaymentItem {
  id: string;
  amount: number | string;
  paymentDate: string | Date;
  paymentMethod: string;
  transactionRef?: string | null;
  invoice?: {
    id: string;
    invoiceNumber: string;
  } | null;
  [key: string]: any;
}

export interface CustomerEventBookingItem {
  id: string;
  bookingNumber: string;
  title: string;
  startDate: string | Date;
  endDate?: string | Date | null;
  status: string;
  journeyStatus?: string;
  location?: string | null;
  venue?: string | null;
  subEvents?: Array<{
    id: string;
    name: string;
    eventDate: string | Date;
    startTime?: string | null;
    endTime?: string | null;
    eventStartTime?: string | null;
    venue?: string | null;
    locationVenue?: string | null;
    venueAddress?: string | null;
    googleMapsUrl?: string | null;
    staffAssignments?: Array<{
      id: string;
      role?: string | null;
      status?: string | null;
      payoutAmount?: number | string | null;
      notes?: string | null;
      user?: {
        id: string;
        name: string;
        email?: string | null;
        phone?: string | null;
        designation?: string | null;
        skills?: string[];
        employmentType?: string | null;
      } | null;
    }>;
  }>;
  [key: string]: any;
}

export interface CustomerLeadItem {
  id: string;
  leadNumber?: string | null;
  leadCode?: string | null;
  title: string;
  status: string;
  createdAt: string | Date;
  eventDate?: string | Date | null;
  budget?: number | null;
  assignedTo?: { name?: string | null } | null;
  quotations?: Array<{
    id: string;
    quotationNumber?: string;
    quotationCode?: string;
    title?: string;
    totalAmount: number | string;
    status: string;
    createdAt: string | Date;
    quotationRevisions?: Array<{
      grandTotal?: number | string | null;
      revisionNumber?: number | null;
      [key: string]: any;
    }> | null;
    [key: string]: any;
  }>;
  [key: string]: any;
}

export interface CustomerSelectionItem {
  id: string;
  title: string;
  status: string;
  isSelectionLocked?: boolean;
  isStoragePurged?: boolean;
  purgedAt?: string | Date | null;
  selectionDeadline?: string | Date | null;
  pinCode?: string | null;
  createdAt?: string | Date;
  eventBooking?: {
    id: string;
    title: string;
    bookingNumber: string;
  } | null;
  galleryFolders?: Array<{
    id: string;
    name: string;
    _count?: { photos: number };
  }>;
  _count?: { items: number; galleryFolders: number };
  [key: string]: any;
}

export interface Customer360Profile {
  id: string;
  firstName: string;
  lastName: string;
  name?: string;
  companyName?: string | null;
  customerCode?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  portalPin?: string | null;
  portalAccessCode?: string | null;
  isPortalActive?: boolean;
  portalAccessGranted?: boolean;
  isConfirmed?: boolean;
  tenant?: { id: string; name: string; [key: string]: any } | null;
  branch?: { id: string; name: string; code?: string | null; [key: string]: any } | null;
  createdAt: string | Date;
  address?: string | null;
  city?: { id: string; name: string } | null;
  state?: { id: string; name: string } | null;
  invoices?: CustomerInvoiceItem[];
  payments?: CustomerPaymentItem[];
  creditNotes?: Array<Record<string, unknown>>;
  leads?: CustomerLeadItem[];
  eventBookings?: CustomerEventBookingItem[];
  storageRecords?: Array<Record<string, unknown>>;
  clientSelections?: CustomerSelectionItem[];
  _count?: {
    leads?: number;
    invoices?: number;
    creditNotes?: number;
    payments?: number;
    eventBookings?: number;
    storageRecords?: number;
    clientSelections?: number;
  };
  [key: string]: any;
}

export interface CustomerStaffMember {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  designation?: string | null;
  skills?: string[];
  employmentType?: string | null;
}

export interface Customer360ClientProps {
  customer: Customer360Profile;
  staffList?: CustomerStaffMember[];
}

export function Customer360Client({
  customer,
  staffList = [],
}: Customer360ClientProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('overview');

  const trLeadStage = (s: string) =>
    ({
      NEW: t('leads.stages.newShort'),
      QUALIFIED: t('leads.stages.qualified'),
      QUOTATION_SENT: t('leads.stages.quotationSent'),
      NEGOTIATION: t('leads.stages.negotiation'),
      WON: t('leads.stages.wonShort'),
      LOST: t('leads.stages.lost'),
    }[s] ?? s);

  const trQuoteStatus = (s: string) =>
    ({
      DRAFT: t('quotations.statuses.draft'),
      SENT: t('quotations.statuses.sent'),
      VIEWED: t('quotations.statuses.viewed'),
      NEGOTIATION: t('quotations.statuses.negotiation'),
      APPROVED: t('quotations.statuses.approved'),
      ACCEPTED: t('quotations.statuses.accepted'),
      REJECTED: t('quotations.statuses.rejected'),
      EXPIRED: t('quotations.statuses.expired'),
      CONVERTED: t('quotations.statuses.converted'),
    }[s] ?? s);

  const trBoardStatus = (s: string) =>
    ({
      DRAFT: t('customers.boardStatuses.DRAFT'),
      OPEN: t('customers.boardStatuses.OPEN'),
      SHARED: t('customers.boardStatuses.SHARED'),
      SUBMITTED: t('customers.boardStatuses.SUBMITTED'),
      LOCKED: t('customers.boardStatuses.LOCKED'),
      COMPLETED: t('customers.boardStatuses.COMPLETED'),
    }[s] ?? s);

  const fullName =
    [customer.firstName, customer.lastName].filter(Boolean).join(' ').trim() ||
    customer.name ||
    'Customer Profile';

  const invoices = customer.invoices || [];
  const payments = customer.payments || [];
  const creditNotes = customer.creditNotes || [];
  const leads = customer.leads || [];
  const eventBookings = customer.eventBookings || [];
  const storageRecords = customer.storageRecords || [];
  const [selections, setSelections] = useState<CustomerSelectionItem[]>(customer.clientSelections || []);

  // One-Click Storage Purge Dialog State
  const [purgingSelection, setPurgingSelection] = useState<CustomerSelectionItem | null>(null);
  const [purgeConfirmationText, setPurgeConfirmationText] = useState('');
  const [isPendingPurge, startPurgeTransition] = useTransition();

  const handleConfirmPurgeStorage = () => {
    if (!purgingSelection) return;

    startPurgeTransition(async () => {
      const result = await purgeSelectionStorageAction(purgingSelection.id);
      if (!result.success || !result.data) {
        toast.error(result.error || t('customers.toastPurgeFailed'));
        return;
      }

      const purgeData = result.data as { purgedAt?: string | Date; deletedFilesCount?: number };
      setSelections((prev) =>
        prev.map((s) =>
          s.id === purgingSelection.id
            ? {
                ...s,
                isStoragePurged: true,
                purgedAt: purgeData.purgedAt || new Date(),
              }
            : s
        )
      );

      const deletedCount = purgeData.deletedFilesCount ?? 0;
      toast.success(t('customers.toastPurgedCloud', { count: deletedCount }));
      setPurgingSelection(null);
      setPurgeConfirmationText('');
    });
  };

  // Financial aggregates
  const totalInvoiced = invoices.reduce(
    (sum: number, inv: CustomerInvoiceItem) => sum + Number(inv.grandTotal || 0),
    0
  );
  const totalPaid = invoices.reduce(
    (sum: number, inv: CustomerInvoiceItem) => sum + Number(inv.paidAmount || 0),
    0
  );
  const totalBalanceDue = Math.max(0, totalInvoiced - totalPaid);

  // Portal credentials state
  const [portalPin, setPortalPin] = useState<string | null>(customer.portalPin || null);
  const [portalAccessCode, setPortalAccessCode] = useState<string | null>(customer.portalAccessCode || null);
  const [isGeneratingPin, setIsGeneratingPin] = useState(false);

  // Generate or reset secure 6-digit PIN
  const handleGeneratePin = async () => {
    setIsGeneratingPin(true);
    try {
      const res = await generateOrResetPortalPinAction(customer.id);
      if (res.success && res.pin) {
        setPortalPin(res.pin);
        if (res.portalAccessCode) {
          setPortalAccessCode(res.portalAccessCode);
        }
        toast.success(t('customers.toastPinGenerated'));
      } else {
        toast.error(res.error || t('customers.toastPinGenerateFailed'));
      }
    } catch (err: unknown) {
      toast.error((err as Error).message || t('customers.toastPinGenerateFailed'));
    } finally {
      setIsGeneratingPin(false);
    }
  };

  // Copy full portal URL
  const handleCopyPortalLink = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const code = portalAccessCode || customer.portalAccessCode || customer.customerCode;
    const portalUrl = `${origin}/portal/${code}`;
    navigator.clipboard.writeText(portalUrl);
    toast.success(t('customers.toastPortalLinkCopied'));
  };

  // Share portal credentials via WhatsApp
  const handleShareOnWhatsApp = () => {
    const rawPhone = customer.whatsapp || customer.phone || '';
    const cleanPhone = rawPhone.replace(/\D/g, '');
    const targetPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const code = portalAccessCode || customer.portalAccessCode || customer.customerCode;
    const portalLink = `${origin}/portal/${code}`;
    const studioName = customer.tenant?.name || 'our studio';

    const message = `Hello *${fullName}*,\n\nHere are your private client portal credentials with *${studioName}*:\n\n🔗 *Portal Link:* ${portalLink}\n📱 *Registered Mobile:* ${customer.phone || customer.whatsapp || 'Your Mobile'}\n🔑 *Secure PIN:* ${portalPin || 'Contact Studio'}\n\nYou can track your event milestones, view invoices, and review your photo selections anytime.\n\nWarm regards,\n*${studioName}*`;

    const encodedMessage = encodeURIComponent(message);
    const waUrl = targetPhone
      ? `https://wa.me/${targetPhone}?text=${encodedMessage}`
      : `https://wa.me/?text=${encodedMessage}`;

    window.open(waUrl, '_blank');
  };

  // Copy portal code
  const handleCopyPortalCode = () => {
    const code = portalAccessCode || customer.portalAccessCode;
    if (code) {
      navigator.clipboard.writeText(code);
      toast.success(t('customers.toastPortalLinkCopied'));
    }
  };

  // Lead status badge
  const getLeadStatusColor = (status: string) => {
    switch (status) {
      case 'NEW':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300';
      case 'QUALIFIED':
        return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300';
      case 'QUOTATION_SENT':
        return 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300';
      case 'NEGOTIATION':
        return 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300';
      case 'WON':
        return 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300';
      case 'LOST':
        return 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300';
    }
  };

  return (
    <div className="space-y-6">
      {/* Back link & Top Bar */}
      <div className="flex items-center justify-between">
        <Link
          href="/customers"
          className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-foreground transition-colors gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('customers.backToCustomers')}
        </Link>
        <div className="flex items-center gap-2">
          {customer.portalAccessGranted ? (
            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 gap-1 font-medium">
              <ShieldCheck className="w-3 h-3" />
              {t('customers.portalActiveBadge')}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">
              {t('customers.portalPendingBadge')}
            </Badge>
          )}
        </div>
      </div>

      {/* Customer 360 Header Profile Card */}
      <div className="bg-card p-6 rounded-2xl border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold text-xl font-mono shrink-0">
            {customer.firstName?.[0] || 'C'}
            {customer.lastName?.[0] || ''}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {fullName}
              </h1>
              <Badge variant="outline" className="font-mono text-xs">
                {customer.customerCode}
              </Badge>
              {customer.isConfirmed && (
                <Badge className="bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950 dark:text-blue-300 text-[10px]">
                  {t('customers.confirmedClient')}
                </Badge>
              )}
            </div>

            {/* Contact details */}
            <div
              className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground pt-1"
              suppressHydrationWarning
            >
              {customer.phone && (
                <span className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-primary" />
                  {customer.phone}
                </span>
              )}
              {customer.email && (
                <span className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-primary" />
                  {customer.email}
                </span>
              )}
              {(customer.city?.name || customer.state?.name) && (
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  {[customer.city?.name, customer.state?.name]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              )}
              {customer.branch?.name && (
                <span className="flex items-center gap-1.5">
                  <Building className="w-3.5 h-3.5 text-primary" />
                  {customer.branch.name}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Quick Balance & Upload Media */}
        <div className="flex flex-wrap items-center gap-4 self-start md:self-auto">
          <div className="flex items-center gap-6 bg-muted/40 p-3.5 rounded-xl border">
            <div>
              <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                {t('invoices.kpiTotalInvoiced')}
              </div>
              <div
                className="text-base font-bold font-mono text-foreground"
                suppressHydrationWarning
              >
                {formatMoney(totalInvoiced)}
              </div>
            </div>
            <div className="w-px h-8 bg-border" />
            <div>
              <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                {t('invoices.colBalanceDue')}
              </div>
              <div
                className={`text-base font-bold font-mono ${
                  totalBalanceDue > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
                suppressHydrationWarning
              >
                {formatMoney(totalBalanceDue)}
              </div>
            </div>
          </div>

          <UniversalUploaderModal
            preSelectedCustomerId={customer.id}
            title={t('customers.uploadModalTitle', { name: fullName })}
            description={t('customers.uploadModalDesc')}
          />
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-6 max-w-[950px]">
          <TabsTrigger value="overview">{t('customers.tabOverview')}</TabsTrigger>
          <TabsTrigger value="financials" className="relative">
            {t('customers.tabFinancials')}
            {invoices.length > 0 && (
              <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-primary/10 text-primary">
                {invoices.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="events" className="relative">
            {t('customers.tabEventsRoster')}
            {eventBookings.length > 0 && (
              <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                {eventBookings.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="leads" className="relative">
            {t('customers.tabLeadsQuotes')}
            {leads.length > 0 && (
              <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-muted text-muted-foreground">
                {leads.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="selections" className="relative">
            {t('customers.tabSelectionsGallery')}
            {selections.length > 0 && (
              <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                {selections.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="media" className="relative">
            {t('customers.tabMediaProofs')}
            {storageRecords.length > 0 && (
              <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                {storageRecords.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: OVERVIEW */}
        <TabsContent value="overview" className="space-y-6 mt-6">
          {/* 4 Overview KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
                  <span>{t('customers.lifetimeRevenue')}</span>
                  <Receipt className="w-4 h-4 text-muted-foreground" />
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
                    ? t('customers.acrossBillingsSingle')
                    : t('customers.acrossBillingsPlural', { count: invoices.length })}
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
                  <span>{t('customers.collectedAdvances')}</span>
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
                  {payments.length === 1
                    ? t('customers.verifiedTxnSingle')
                    : t('customers.verifiedTxnPlural', { count: payments.length })}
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
                  {totalBalanceDue <= 0
                    ? t('customers.allDuesSettled')
                    : t('customers.pendingReceivables')}
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
                  <span>{t('dashboard.activeBookings')}</span>
                  <CalendarCheck2 className="w-4 h-4 text-primary" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-foreground font-mono">
                  {eventBookings.length}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {t('customers.scheduledCeremonies', {
                    count: eventBookings.reduce(
                      (acc: number, b: CustomerEventBookingItem) => acc + (b.subEvents?.length || 0),
                      0
                    ),
                  })}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Column: Client Details & Portal */}
            <div className="lg:col-span-1 space-y-6">
              {/* Profile Details Card */}
              <Card className="shadow-xs">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <User className="w-4 h-4 text-primary" />
                    {t('customers.customerRecordTitle')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div>
                    <span className="text-muted-foreground block">{t('customers.colCustomerCode')}</span>
                    <span className="font-mono font-medium text-foreground">
                      {customer.customerCode}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">{t('customers.clientNameLabel')}</span>
                    <span className="font-medium text-foreground">{fullName}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">{t('common.phone')}</span>
                    <span className="font-medium text-foreground">
                      {customer.phone || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">{t('common.email')}</span>
                    <span className="font-medium text-foreground">
                      {customer.email || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">{t('common.whatsapp')}</span>
                    <span className="font-medium text-foreground">
                      {customer.whatsapp || customer.phone || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">{t('customers.branchLabel')}</span>
                    <span className="font-medium text-foreground">
                      {customer.branch?.name || t('customers.defaultBranch')}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">{t('customers.memberSince')}</span>
                    <span className="font-medium text-foreground" suppressHydrationWarning>
                      {customer.createdAt
                        ? format(new Date(customer.createdAt), 'PP')
                        : 'N/A'}
                    </span>
                  </div>
                </CardContent>
              </Card>

              {/* Secure 2FA Client Portal Credentials Card */}
              <Card className="shadow-xs bg-card border">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-primary" />
                      <span>{t('customers.portal2faTitle')}</span>
                    </CardTitle>
                    {portalPin ? (
                      <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-[10px]">
                        {t('customers.twoFaActiveBadge')}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 text-[10px]">
                        {t('customers.pinPendingBadge')}
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3.5 text-xs">
                  <p className="text-muted-foreground leading-relaxed">
                    {t('customers.portal2faDesc')}
                  </p>

                  {/* Credentials Box */}
                  <div className="space-y-2 p-3 rounded-xl bg-muted/30 border">
                    {/* Registered Mobile */}
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-muted-foreground">{t('customers.mobileLoginId')}:</span>
                      <span className="font-mono font-semibold text-foreground">
                        {customer.phone || customer.whatsapp || t('bookings.noPhone')}
                      </span>
                    </div>

                    {/* Secure PIN */}
                    <div className="flex items-center justify-between pt-1 border-t border-border/50">
                      <span className="text-[11px] text-muted-foreground">{t('customers.securePinLabel')}:</span>
                      {portalPin ? (
                        <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400 tracking-widest">
                          {portalPin}
                        </span>
                      ) : (
                        <span className="text-[11px] text-amber-600 italic">{t('customers.notGenerated')}</span>
                      )}
                    </div>

                    {/* Access Code */}
                    <div className="flex items-center justify-between pt-1 border-t border-border/50">
                      <span className="text-[11px] text-muted-foreground">{t('customers.directAccessCode')}:</span>
                      <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-primary">
                        <span>{portalAccessCode || customer.portalAccessCode || customer.customerCode}</span>
                        <button
                          type="button"
                          onClick={handleCopyPortalLink}
                          className="hover:text-foreground p-0.5"
                          title={t('bookings.copyClientLink')}
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="space-y-2 pt-1">
                    {/* WhatsApp Share Button */}
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleShareOnWhatsApp}
                      disabled={!portalPin && !portalAccessCode}
                      className="w-full h-8 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{t('bookings.shareOnWhatsapp')}</span>
                    </Button>

                    <div className="grid grid-cols-2 gap-2">
                      {/* Generate / Reset PIN Button */}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleGeneratePin}
                        disabled={isGeneratingPin}
                        className="h-8 text-[11px] flex items-center justify-center gap-1"
                      >
                        {isGeneratingPin ? (
                          <RefreshCw className="w-3 h-3 animate-spin" />
                        ) : (
                          <KeyRound className="w-3 h-3" />
                        )}
                        <span>{portalPin ? t('customers.resetPinBtn') : t('customers.generatePinBtn')}</span>
                      </Button>

                      {/* Preview Portal Link */}
                      <a
                        href={`/portal/${portalAccessCode || customer.portalAccessCode || customer.customerCode}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 text-[11px] inline-flex items-center justify-center gap-1 rounded-md border border-input bg-background hover:bg-accent hover:text-accent-foreground font-medium"
                      >
                        <span>{t('customers.previewPortalBtn')}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Right Column: Recent Activity Feed */}
            <div className="lg:col-span-2 space-y-6">
              <Card className="shadow-xs">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Clock className="w-4 h-4 text-primary" />
                    {t('customers.timelineFeedTitle')}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {t('customers.timelineFeedDesc')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {payments.length === 0 &&
                  eventBookings.length === 0 &&
                  leads.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground text-sm">
                      {t('customers.noRecentActivity')}
                    </div>
                  ) : (
                    <div className="relative border-l border-border ml-3 space-y-6 py-2">
                      {/* Recent Payments */}
                      {payments.slice(0, 5).map((pmt: CustomerPaymentItem & { receiptNumber?: string }) => (
                        <div key={pmt.id} className="ml-6 relative">
                          <span className="absolute -left-[31px] top-1 w-4 h-4 rounded-full bg-emerald-100 text-emerald-600 border border-emerald-300 flex items-center justify-center">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                          </span>
                          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-baseline gap-1">
                            <h4 className="text-sm font-semibold text-foreground">
                              {t('customers.paymentReceivedLog', {
                                method: pmt.paymentMethod,
                                amount: formatMoney(Number(pmt.amount)),
                              })}
                            </h4>
                            <span
                              className="text-xs text-muted-foreground"
                              suppressHydrationWarning
                            >
                              {pmt.paymentDate
                                ? format(new Date(pmt.paymentDate), 'dd MMM yyyy, p')
                                : ''}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                            {t('customers.receiptPrefix', { code: pmt.receiptNumber || '' })}
                            {pmt.transactionRef ? ` • ${pmt.transactionRef}` : ''}
                          </p>
                        </div>
                      ))}

                      {/* Event Bookings (with Read-Only Functions & Venues Summary) */}
                      {eventBookings.slice(0, 3).map((b: CustomerEventBookingItem & { createdAt?: string | Date; endDate?: string | Date | null }) => (
                        <div key={b.id} className="ml-6 relative space-y-2">
                          <span className="absolute -left-[31px] top-1 w-4 h-4 rounded-full bg-blue-100 text-blue-600 border border-blue-300 flex items-center justify-center">
                            <CalendarCheck2 className="w-2.5 h-2.5" />
                          </span>
                          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-baseline gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm font-semibold text-foreground">
                                {t('customers.bookingConfirmedLog', { code: b.title })}
                              </h4>
                              <Link
                                href={`/operations/bookings/${b.id}`}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                              >
                                <span>{t('customers.editInManageProject')}</span>
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                            </div>
                            <span
                              className="text-xs text-muted-foreground"
                              suppressHydrationWarning
                            >
                              {b.createdAt ? format(new Date(b.createdAt), 'PP') : ''}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {t('customers.bookingLockedRange', {
                              code: b.bookingNumber,
                              start: format(new Date(b.startDate), 'PP'),
                              end: b.endDate ? format(new Date(b.endDate), 'PP') : 'N/A',
                            })}
                          </p>

                          {b.subEvents && b.subEvents.length > 0 && (
                            <div className="rounded-lg border bg-muted/20 p-2.5 space-y-2 mt-1.5">
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                {t('customers.functionsVenuesCount', { count: b.subEvents.length })}
                              </div>
                              <div className="space-y-1.5">
                                {b.subEvents.map((se) => {
                                  const mapHref = buildGoogleMapsUrl({
                                    googleMapsUrl: se.googleMapsUrl,
                                    venue: se.locationVenue || se.venue,
                                    address: se.venueAddress,
                                  });
                                  const callText = formatTimeDisplay(se.startTime) || se.startTime || '—';
                                  const packText = formatTimeDisplay(se.endTime) || se.endTime || '';
                                  const muhuratText = formatTimeDisplay(se.eventStartTime);

                                  return (
                                    <div
                                      key={se.id}
                                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs bg-background/80 rounded-md px-2.5 py-2 border"
                                    >
                                      <div className="space-y-0.5 min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-semibold text-foreground">{se.name}</span>
                                          <span className="text-[11px] text-muted-foreground">
                                            {se.eventDate ? format(new Date(se.eventDate), 'dd MMM yyyy') : ''}
                                          </span>
                                          <span className="text-[11px] font-mono text-foreground/80">
                                            {callText}{packText ? ` – ${packText}` : ''}
                                          </span>
                                          {muhuratText && (
                                            <span className="text-[10px] px-1.5 py-0 rounded bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border border-purple-200/70">
                                              {t('customers.muhuratPrefix')} {muhuratText}
                                            </span>
                                          )}
                                        </div>
                                        {(se.locationVenue || se.venue || se.venueAddress) && (
                                          <div className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                                            <MapPin className="w-3 h-3 shrink-0" />
                                            <span className="truncate">
                                              {[se.locationVenue || se.venue, se.venueAddress].filter(Boolean).join(' — ')}
                                            </span>
                                          </div>
                                        )}
                                      </div>

                                      {mapHref && (
                                        <a
                                          href={mapHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline shrink-0"
                                        >
                                          <ExternalLink className="w-3 h-3" />
                                          <span>{hasExplicitMapPin(se.googleMapsUrl) ? t('customers.openMap') : t('customers.searchVenue')}</span>
                                        </a>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}

                      {/* Leads */}
                      {leads.slice(0, 3).map((ld: CustomerLeadItem) => (
                        <div key={ld.id} className="ml-6 relative">
                          <span className="absolute -left-[31px] top-1 w-4 h-4 rounded-full bg-purple-100 text-purple-600 border border-purple-300 flex items-center justify-center">
                            <Briefcase className="w-2.5 h-2.5" />
                          </span>
                          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-baseline gap-1">
                            <h4 className="text-sm font-semibold text-foreground">
                              {t('customers.leadCreatedLog', { code: ld.leadCode || '' })}
                            </h4>
                            <span
                              className="text-xs text-muted-foreground"
                              suppressHydrationWarning
                            >
                              {ld.createdAt ? format(new Date(ld.createdAt), 'PP') : ''}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {t('customers.stagePrefix')} <strong className="text-primary">{trLeadStage(ld.status)}</strong> •{' '}
                            {t('customers.assignedToPrefix')} {ld.assignedTo?.name || t('common.unassigned')}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: FINANCIALS */}
        <TabsContent value="financials" className="space-y-6 mt-6">
          <CustomerFinancePanel
            customerId={customer.id}
            customerName={fullName}
            invoices={invoices}
            allPayments={payments}
            creditNotes={creditNotes}
          />
        </TabsContent>

        {/* TAB 3: EVENTS & ROSTER */}
        <TabsContent value="events" className="space-y-6 mt-6">
          <CustomerEventPanel
            customerId={customer.id}
            customerName={fullName}
            eventBookings={eventBookings}
            staffList={staffList}
          />
        </TabsContent>

        {/* TAB 4: LEADS & QUOTATIONS */}
        <TabsContent value="leads" className="space-y-6 mt-6">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold">{t('customers.historicalLeadsQuotes')}</h2>
              <p className="text-xs text-muted-foreground">
                {t('customers.historicalLeadsDesc')}
              </p>
            </div>
          </div>

          {leads.length === 0 ? (
            <Card className="border-dashed shadow-xs">
              <CardContent className="py-12 text-center text-muted-foreground text-sm">
                {t('customers.noLeadsFound')}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {leads.map((ld: CustomerLeadItem) => {
                const quotes = ld.quotations || [];

                return (
                  <Card key={ld.id} className="shadow-xs overflow-hidden">
                    <CardHeader className="bg-muted/30 border-b p-4">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-sm text-foreground">
                              {ld.leadCode}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-semibold ${getLeadStatusColor(
                                ld.status
                              )}`}
                            >
                              {trLeadStage(ld.status)}
                            </span>
                          </div>
                          <div
                            className="text-xs text-muted-foreground"
                            suppressHydrationWarning
                          >
                            {t('customers.executiveColon')} {ld.assignedTo?.name || t('common.unassigned')} • {t('customers.createdColon')}{' '}
                            {ld.createdAt ? format(new Date(ld.createdAt), 'PP') : ''}
                          </div>
                        </div>

                        <Link href={`/leads/${ld.id}`}>
                          <Button variant="outline" size="sm" className="gap-1 text-xs">
                            <Eye className="w-3.5 h-3.5" />
                            {t('customers.viewLeadPipeline')}
                          </Button>
                        </Link>
                      </div>
                    </CardHeader>

                    <CardContent className="p-4 space-y-3">
                      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        {t('customers.quotationsCountLabel', { count: quotes.length })}
                      </h4>

                      {quotes.length === 0 ? (
                        <p className="text-xs text-muted-foreground italic">
                          {t('customers.noQuotesForLead')}
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {quotes.map((q: NonNullable<CustomerLeadItem['quotations']>[number]) => {
                            const latestRev = q.quotationRevisions?.[0];
                            const grandTotal =
                              latestRev?.grandTotal || q.totalAmount || 0;

                            return (
                              <div
                                key={q.id}
                                className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 p-3 rounded-lg border bg-card text-xs hover:border-primary/40 transition-colors"
                              >
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-semibold text-primary">
                                      {q.quotationCode || q.id.slice(0, 8)}
                                    </span>
                                    <Badge
                                      variant={
                                        q.status === 'ACCEPTED' ||
                                        q.status === 'APPROVED'
                                          ? 'default'
                                          : 'outline'
                                      }
                                      className="text-[10px]"
                                    >
                                      {trQuoteStatus(q.status)}
                                    </Badge>
                                    <span className="text-muted-foreground">
                                      {t('customers.revisionShort', { rev: latestRev?.revisionNumber || 1 })}
                                    </span>
                                  </div>
                                  <div
                                    className="text-sm font-bold text-foreground font-mono"
                                    suppressHydrationWarning
                                  >
                                    {formatMoney(Number(grandTotal))}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  <Link href={`/sales/quotations/${q.id}`}>
                                    <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs">
                                      <Eye className="w-3 h-3" />
                                      {t('customers.viewBtn')}
                                    </Button>
                                  </Link>
                                  <Link
                                    href={`/sales/quotations/${q.id}/print`}
                                    target="_blank"
                                  >
                                    <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs">
                                      <Printer className="w-3 h-3" />
                                      {t('common.print')}
                                    </Button>
                                  </Link>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* TAB 5: MEDIA & CLOUD STORAGE */}
        <TabsContent value="media" className="space-y-6 mt-6">
          <BookingMediaManager
            customerId={customer.id}
            customerName={fullName}
            bookingId={eventBookings[0]?.id}
            bookingTitle={eventBookings[0]?.title}
            initialStorageRecords={storageRecords}
          />
        </TabsContent>

        {/* TAB: SELECTIONS & PHOTO GALLERIES */}
        <TabsContent value="selections" className="space-y-6 mt-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card p-4 rounded-xl border border-border/80">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
                <FolderUp className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                <span>{t('customers.clientSelectionGalleries')}</span>
              </h2>
              <p className="text-xs text-muted-foreground">
                {t('customers.clientSelectionsDesc')}
              </p>
            </div>

            <Link href="/operations/selections">
              <Button size="sm" variant="outline" className="flex items-center gap-1.5 text-xs">
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t('customers.allOperationsBoards')}</span>
              </Button>
            </Link>
          </div>

          {selections.length === 0 ? (
            <Card className="border-dashed border-2 bg-card/40">
              <CardContent className="py-12 flex flex-col items-center justify-center text-center space-y-4">
                <div className="p-4 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400">
                  <FolderUp className="w-8 h-8" />
                </div>
                <div className="max-w-md space-y-1">
                  <h3 className="text-base font-semibold">{t('customers.noSelectionBoardsTitle')}</h3>
                  <p className="text-xs text-muted-foreground">
                    {t('customers.noSelectionBoardsDesc', { name: fullName })}
                  </p>
                </div>
                <Link href="/operations/selections">
                  <Button size="sm" className="gap-1.5">
                    <span>{t('customers.goToPhotoSelections')}</span>
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {selections.map((board: CustomerSelectionItem) => {
                const totalPhotos =
                  board.galleryFolders?.reduce(
                    (acc: number, f: { _count?: { photos: number } }) => acc + (f._count?.photos || 0),
                    0
                  ) ||
                  board._count?.items ||
                  0;

                return (
                  <Card key={board.id} className="shadow-xs overflow-hidden border border-border/80">
                    <CardHeader className="bg-muted/30 border-b p-4">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-foreground">
                              {board.title}
                            </span>
                            <Badge
                              variant={board.status === 'COMPLETED' || board.status === 'SUBMITTED' ? 'default' : 'outline'}
                              className="text-[10px]"
                            >
                              {trBoardStatus(board.status)}
                            </Badge>
                            {board.isSelectionLocked && (
                              <Badge variant="destructive" className="text-[10px] flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5" /> {t('customers.boardLocked')}
                              </Badge>
                            )}
                            {board.isStoragePurged && (
                              <Badge
                                variant="outline"
                                className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px] font-semibold flex items-center gap-1"
                              >
                                <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                <span>{t('customers.storageCleared')} ({board.purgedAt ? format(new Date(board.purgedAt), 'PP') : ''})</span>
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-3">
                            {board.eventBooking && (
                              <span>
                                {t('customers.eventPrefix')} <strong>{board.eventBooking.title}</strong> ({board.eventBooking.bookingNumber})
                              </span>
                            )}
                            {board.pinCode && (
                              <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-[11px]">
                                PIN: {board.pinCode}
                              </span>
                            )}
                            {board.createdAt && (
                              <span>{t('customers.createdAtShort', { date: format(new Date(board.createdAt), 'PP') })}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {/* Open Gallery */}
                          <a
                            href={`/gallery/selection/${board.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs gap-1">
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>{t('bookings.openGallery')}</span>
                            </Button>
                          </a>

                          {/* BYOS Folder Uploader */}
                          <ByosFolderUploader
                            selectionId={board.id}
                            selectionTitle={board.title}
                            triggerButton={
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 px-2 text-xs flex items-center gap-1 border-violet-500/30 text-violet-600 dark:text-violet-400 hover:bg-violet-500/10"
                                title={t('customers.folderUploadBtn')}
                              >
                                <FolderUp className="w-3.5 h-3.5" />
                                <span>{t('customers.folderUploadBtn')}</span>
                              </Button>
                            }
                          />

                          {/* Direct Upload */}
                          <UniversalUploaderModal
                            preSelectedCustomerId={customer.id}
                            preSelectedEventBookingId={board.eventBooking?.id}
                            preSelectedSelectionBoardId={board.id}
                            defaultGalleryMode="SELECTION"
                            title={`${t('customers.uploadBtn')}: ${board.title}`}
                            description={t('customers.uploadModalDesc')}
                            triggerButton={
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 px-2 text-xs flex items-center gap-1 border-primary/30 text-primary hover:bg-primary/10"
                                title={t('customers.uploadBtn')}
                              >
                                <UploadCloud className="w-3.5 h-3.5" />
                                <span>{t('customers.uploadBtn')}</span>
                              </Button>
                            }
                          />

                          {/* One-Click Storage Purge Action */}
                          {board.isStoragePurged ? (
                            <Badge
                              variant="outline"
                              className="h-8 px-2.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10 flex items-center gap-1.5 cursor-default shrink-0"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{t('customers.storageCleared')}</span>
                            </Badge>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setPurgingSelection(board);
                                setPurgeConfirmationText('');
                              }}
                              disabled={isPendingPurge}
                              className="h-8 px-2.5 text-xs flex items-center gap-1.5 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/50 shrink-0 font-medium"
                              title={t('customers.clearCloudStorageBtn')}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                              <span>🧹 {t('customers.clearCloudStorageBtn')}</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="p-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="p-2.5 rounded-lg bg-muted/40 border">
                          <span className="text-[11px] text-muted-foreground block">{t('customers.totalPhotosLabel')}</span>
                          <span className="font-mono font-bold text-sm text-foreground">{totalPhotos} {t('customers.assetsUnit')}</span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-muted/40 border">
                          <span className="text-[11px] text-muted-foreground block">{t('customers.foldersStructureLabel')}</span>
                          <span className="font-mono font-bold text-sm text-foreground">
                            {board.galleryFolders?.length || 1} {t('customers.folderUnit')}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-muted/40 border">
                          <span className="text-[11px] text-muted-foreground block">{t('customers.clientSelectionsLabel')}</span>
                          <span className="font-mono font-bold text-sm text-purple-600 dark:text-purple-400">
                            {board._count?.items || 0} {t('customers.pickedUnit')}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-muted/40 border">
                          <span className="text-[11px] text-muted-foreground block">{t('customers.cloudStorageLabel')}</span>
                          <span className={`font-semibold text-xs ${board.isStoragePurged ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                            {board.isStoragePurged ? t('customers.cleanedStorageState') : t('customers.activeCloudFiles')}
                          </span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Strict Confirmation Alert Dialog: One-Click Storage Purge */}
      <Dialog
        open={Boolean(purgingSelection)}
        onOpenChange={(open) => {
          if (!open) {
            setPurgingSelection(null);
            setPurgeConfirmationText('');
          }
        }}
      >
        <DialogContent className="max-w-md border-rose-500/50 shadow-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
              <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30">
                <Trash2 className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-rose-600 dark:text-rose-400">
                  {t('customers.purgeDialogTitle')}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground whitespace-pre-line mt-1">
                  {t('customers.purgeDialogWarn', {
                    count:
                      purgingSelection?.galleryFolders?.reduce(
                        (acc: number, f: { _count?: { photos: number } }) => acc + (f._count?.photos || 0),
                        0
                      ) ||
                      purgingSelection?._count?.items ||
                      0,
                    title: purgingSelection?.title || '',
                  })}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {purgingSelection && (
            <div className="space-y-4 py-2">
              {/* Target Project Summary */}
              <div className="p-3 rounded-lg bg-muted/50 border text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('customers.selectionBoardLabel')}</span>
                  <span className="font-semibold text-foreground">{purgingSelection.title}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('customers.customerLabel')}</span>
                  <span className="font-semibold text-foreground">
                    {fullName} ({customer.customerCode})
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('customers.totalPhotosGalleryLabel')}</span>
                  <span className="font-mono font-bold text-foreground">
                    {purgingSelection.galleryFolders?.reduce(
                      (acc: number, f: { _count?: { photos: number } }) => acc + (f._count?.photos || 0),
                      0
                    ) ||
                      purgingSelection._count?.items ||
                      0}{' '}
                    {t('customers.assetsUnit')}
                  </span>
                </div>
              </div>

              {/* High Alert Warning Box */}
              <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl space-y-2 text-xs">
                <div className="flex items-start gap-2 text-rose-700 dark:text-rose-300 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t('customers.importantUndoWarn')}</span>
                </div>
                <p className="text-[11px] text-rose-900/80 dark:text-rose-200/80 leading-relaxed pl-6">
                  {t('customers.purgeDialogNote')}
                </p>
                <div className="pt-1.5 border-t border-rose-500/20 text-[11px] text-emerald-800 dark:text-emerald-300 font-medium flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{t('customers.purgeDialogNote')}</span>
                </div>
              </div>

              {/* Safety Confirmation Input */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">
                  {t('customers.purgeConfirmPrompt')} (<strong className="font-mono text-rose-600 select-all">PURGE</strong>)
                </Label>
                <Input
                  value={purgeConfirmationText}
                  onChange={(e) => setPurgeConfirmationText(e.target.value)}
                  placeholder={t('customers.purgePlaceholder')}
                  className="h-9 text-xs font-mono border-rose-500/30 focus-visible:ring-rose-500"
                />
              </div>
            </div>
          )}

          <DialogFooter className="pt-2 gap-2 sm:justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPurgingSelection(null);
                setPurgeConfirmationText('');
              }}
              disabled={isPendingPurge}
            >
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              disabled={isPendingPurge || purgeConfirmationText.trim().toUpperCase() !== 'PURGE'}
              onClick={handleConfirmPurgeStorage}
              className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs gap-1.5 shadow-sm"
            >
              {isPendingPurge ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('customers.purgingCloud')}</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('customers.permanentlyDeleteFiles')}</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

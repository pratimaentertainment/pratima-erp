'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { EntityDetailPage } from '@/components/crud/EntityDetailPage';
import { 
  EntitySidebar, 
  EntitySummary, 
  EntityTabs, 
  EntityMetadata, 
  EntityInfoGrid, 
  EntitySection, 
  EntityStatusTimeline 
} from '@/components/entity-detail';
import { StateBadge, StateTransitionMenu } from '@/components/state-machine';
import { ActionBar } from '@/components/actions';
import { PricingSummary } from '@/components/finance';
import { ActivityFeed } from '@/components/activity';
import { AuditHistory } from '@/components/audit';
import { FileGrid, FileDropzone } from '@/components/files';
import type { FileRecord } from '@/components/files';
import { FilePreviewDialog } from '@/components/document-viewer';
import { RevisionList } from '@/components/revisions';
import { WorkflowProgress } from '@/components/workflow';
import { 
  History, FileText, Download, Copy, Send, CheckCircle2, XCircle, 
  Activity, Shield, Paperclip, Printer, AlertTriangle, RefreshCw, Loader2,
  CalendarCheck2, ShieldCheck, Lock
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatMoney } from '@/lib/currency';
import { formatDate } from '@/lib/date';
import { detectDocumentFinancialAnomaly, normalizePricingMode } from '@/lib/finance/pricing-calculator';
import { changeQuotationStatusAction, createRevisionAction } from '@/actions/quotation.actions';
import { toast } from 'sonner';
import { useTranslation } from '@/providers/i18n-context';
import { WhatsAppShareButton } from './WhatsAppShareButton';
import { ConfirmBookingModal } from './confirm-booking-modal';

interface QuotationDetailViewProps {
  data: any;
}

export function QuotationDetailView({ data }: QuotationDetailViewProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [previewFile, setPreviewFile] = React.useState<FileRecord | null>(null);
  const [confirmBookingOpen, setConfirmBookingOpen] = React.useState(false);

  // 1. Resolve Dynamic Metadata
  const latestRev = data.latestRevision;
  const pricingMode = normalizePricingMode(data.pricingMode || latestRev?.pricingMode);
  const isLumpSum = pricingMode === 'LUMP_SUM';
  const roundOff = Number(data.roundOff ?? latestRev?.roundOff ?? 0);

  // Status and Booking linkage flags
  const isAccepted = data.status === 'ACCEPTED' || data.status === 'CONVERTED' || data.status === 'WON';
  const bookingId = data.eventBooking?.id || (data as any).bookingId;
  const invoiceId = data.invoice?.id;
  const hasConfirmedBooking = isAccepted && !!bookingId;
  const isLocked = isAccepted || data.status === 'APPROVED' || hasConfirmedBooking || Boolean(invoiceId);
  const canConfirmBooking = ['DRAFT', 'SENT', 'VIEWED'].includes(data.status) && !isLocked;

  const quoteNumber = data.quoteNumber || data.quotationNumber || (data.lead?.leadCode ? `${data.lead.leadCode}-R${latestRev?.revisionNumber || 1}` : `QT-${data.id?.slice(0, 8) || 'DRAFT'}`);
  
  const customerName = data.customerName || [data.lead?.customer?.firstName, data.lead?.customer?.lastName].filter(Boolean).join(' ').trim() || data.lead?.customer?.name || data.lead?.customerName || 'Valued Client';
  const customerPhone = data.customerPhone || data.lead?.customer?.phone || data.lead?.customerPhone;
  const customerEmail = data.customerEmail || data.lead?.customer?.email || data.lead?.customerEmail;
  const companyName = data.companyName || data.lead?.customer?.companyName;

  const eventType = data.eventType || data.lead?.inquiry?.eventType || 'Photography Services';
  const title = data.title || (data.lead?.inquiry?.eventType ? `${data.lead.inquiry.eventType} Photography` : 'Commercial Quotation');
  
  const subtotal = Number(data.subtotal ?? latestRev?.subtotal ?? data.totalAmount ?? 0);
  const totalDiscount = Number(data.totalDiscount ?? latestRev?.discountAmount ?? 0);
  const totalTax = Number(data.totalTax ?? latestRev?.taxAmount ?? 0);
  const grandTotal = Number(data.grandTotal ?? latestRev?.grandTotal ?? data.totalAmount ?? 0);
  const rawAdvance = data.advanceRequired ?? latestRev?.advanceRequired;
  const advanceRequired = rawAdvance != null ? Number(rawAdvance) : Math.round(grandTotal * 0.5);

  const issueDate = data.createdAt ? new Date(data.createdAt) : new Date();
  const validUntil = data.validUntil || data.expiryDate ? new Date(data.validUntil || data.expiryDate) : null;
  const version = data.version || latestRev?.revisionNumber || 1;
  const items = data.items || latestRev?.items || [];
  const rawRevisions = data.revisions || (latestRev ? [latestRev] : []);

  const financialAnomaly = detectDocumentFinancialAnomaly({
    pricingMode,
    lumpSumAmount: data.lumpSumAmount ?? latestRev?.lumpSumAmount,
    subtotal,
    discountAmount: totalDiscount,
    taxAmount: totalTax,
    roundOff,
    grandTotal,
    items,
  });

  // Rejection reason resolution from quotation, latest revision, or notes
  const rejectionReason = 
    data.rejectionReason || 
    latestRev?.revisionReason || 
    rawRevisions.find((r: any) => r.revisionReason)?.revisionReason || 
    data.notes || 
    'The client has requested modifications to this proposal scope or schedule.';

  const [isRevising, setIsRevising] = React.useState(false);
  const [isDeclining, setIsDeclining] = React.useState(false);

  const handleAcceptAndRevise = async () => {
    try {
      setIsRevising(true);

      const revisionPayload = {
        quotationId: data.id,
        revisionReason: rejectionReason,
        revisionComment: rejectionReason,
        pricingMode: (data.pricingMode || latestRev?.pricingMode || 'ITEMIZED') as any,
        lumpSumAmount: data.lumpSumAmount != null ? Number(data.lumpSumAmount) : (latestRev?.lumpSumAmount != null ? Number(latestRev.lumpSumAmount) : undefined),
        advanceRequired,
        commitmentTenets: data.commitmentTenets ?? latestRev?.commitmentTenets ?? undefined,
        showCommitmentTenets: data.showCommitmentTenets ?? latestRev?.showCommitmentTenets ?? true,
        subjects: (data.subjects || []).map((s: any) => ({
          id: s.id,
          role: s.role || 'Bride',
          name: s.name,
          phone: s.phone || null,
          email: s.email || null,
          birthDate: s.birthDate || null,
          anniversaryDate: s.anniversaryDate || null,
        })),
        functions: (data.functions || []).map((f: any) => ({
          id: f.id,
          name: f.name,
          date: f.date || null,
          venue: f.venue || null,
        })),
        deliverables: (data.deliverables || []).map((d: any) => ({
          id: d.id,
          name: d.name,
          itemType: d.itemType || 'ALBUM',
          quantity: Number(d.quantity) || 1,
          basePageLimit: d.basePageLimit != null ? Number(d.basePageLimit) : null,
        })),
        items: items.map((item: any) => ({
          id: item.id,
          packageId: item.packageId || null,
          quotationFunctionId: item.quotationFunctionId || item.snapshotExtra?.functionReference || null,
          itemName: item.itemName || 'Photography Service',
          description: item.description || null,
          quantity: Number(item.quantity) || 1,
          unitPrice: isLumpSum ? 0 : (Number(item.unitPrice) || 0),
          itemDiscountType: isLumpSum ? 'NONE' : (item.itemDiscountType || 'NONE'),
          itemDiscountValue: isLumpSum ? 0 : (Number(item.itemDiscountValue) || 0),
          lineItemType: item.lineItemType || 'STANDARD',
        })),
        discount: latestRev?.discountType && latestRev.discountType !== 'NONE' ? {
          discountType: latestRev.discountType,
          discountValue: Number(latestRev.discountValue) || 0,
          couponCode: latestRev.couponCode || undefined,
        } : undefined,
      };

      const res = await createRevisionAction(revisionPayload as any);

      if (res.success) {
        toast.success(t('quotations.toastRevisionCreated'));
        router.push(`/sales/quotations/${res.data.id}/edit`);
      } else {
        toast.error(res.error || t('quotations.toastRevisionFailed'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('quotations.toastRevisionFailed'));
    } finally {
      setIsRevising(false);
    }
  };

  const handleDeclineRequest = async () => {
    try {
      setIsDeclining(true);
      const res = await changeQuotationStatusAction({
        quotationId: data.id,
        status: 'SENT',
        reason: 'Client requested changes declined by studio operator.',
      });

      if (res.success) {
        toast.success(t('quotations.toastRequestDeclined'));
        router.refresh();
      } else {
        toast.error(res.error || t('quotations.toastDeclineFailed'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('quotations.toastDeclineFailed'));
    } finally {
      setIsDeclining(false);
    }
  };

  // 2. Action Handlers
  const handleEdit = () => {
    router.push(`/sales/quotations/${data.id}/edit`);
  };

  const handlePrint = () => {
    window.open(`/sales/quotations/${data.id}/print`, '_blank');
  };

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      const publicQuoteUrl = `${window.location.origin}/quote/${data.id}`;
      navigator.clipboard.writeText(publicQuoteUrl);
      toast.success(t('quotations.toastLinkCopied'));
    }
  };

  const handleTransition = async (newStatus: any) => {
    try {
      const res = await changeQuotationStatusAction({
        quotationId: data.id,
        status: newStatus,
      });
      if (res.success) {
        toast.success(t('quotations.toastStatusUpdated', { status: newStatus }));
        router.refresh();
      } else {
        toast.error(res.error || t('quotations.toastStatusFailed'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('quotations.toastStatusFailed'));
    }
  };

  const statusLabelMap: Record<string, string> = {
    DRAFT: t('quotations.statuses.draft'),
    SENT: t('quotations.statuses.sent'),
    VIEWED: t('quotations.statuses.viewed'),
    NEGOTIATION: t('quotations.statuses.negotiation'),
    APPROVED: t('quotations.statuses.approved'),
    ACCEPTED: t('quotations.statuses.accepted'),
    REJECTED: t('quotations.statuses.rejected'),
    EXPIRED: t('quotations.statuses.expired'),
    CONVERTED: t('quotations.statuses.converted'),
  };
  const translatedStatus = statusLabelMap[String(data.status || '').toUpperCase()] || data.status;

  // 3. Dynamic Workflow Progress Steps
  const getWorkflowSteps = (status: string) => {
    switch (status) {
      case 'DRAFT':
        return [
          { id: '1', label: t('quotations.stepDraft'), status: 'active' as const },
          { id: '2', label: t('quotations.stepReview'), status: 'pending' as const },
          { id: '3', label: t('quotations.stepSent'), status: 'pending' as const },
          { id: '4', label: t('quotations.stepApproved'), status: 'pending' as const },
        ];
      case 'REVIEW':
        return [
          { id: '1', label: t('quotations.stepDraft'), status: 'completed' as const },
          { id: '2', label: t('quotations.stepReview'), status: 'active' as const },
          { id: '3', label: t('quotations.stepSent'), status: 'pending' as const },
          { id: '4', label: t('quotations.stepApproved'), status: 'pending' as const },
        ];
      case 'SENT':
        return [
          { id: '1', label: t('quotations.stepDraft'), status: 'completed' as const },
          { id: '2', label: t('quotations.stepReview'), status: 'completed' as const },
          { id: '3', label: t('quotations.stepSent'), status: 'active' as const },
          { id: '4', label: t('quotations.stepApproved'), status: 'pending' as const },
        ];
      case 'APPROVED':
      case 'ACCEPTED':
      case 'CONVERTED':
        return [
          { id: '1', label: t('quotations.stepDraft'), status: 'completed' as const },
          { id: '2', label: t('quotations.stepReview'), status: 'completed' as const },
          { id: '3', label: t('quotations.stepSent'), status: 'completed' as const },
          { id: '4', label: t('quotations.stepApproved'), status: 'completed' as const },
        ];
      case 'REJECTED':
        return [
          { id: '1', label: t('quotations.stepDraft'), status: 'completed' as const },
          { id: '2', label: t('quotations.stepReview'), status: 'completed' as const },
          { id: '3', label: t('quotations.stepSent'), status: 'completed' as const },
          { id: '4', label: t('quotations.stepRejected'), status: 'rejected' as const },
        ];
      default:
        return [
          { id: '1', label: t('quotations.stepDraft'), status: 'completed' as const },
          { id: '2', label: t('quotations.stepReview'), status: 'completed' as const },
          { id: '3', label: t('quotations.stepSent'), status: 'active' as const },
          { id: '4', label: t('quotations.stepApproved'), status: 'pending' as const },
        ];
    }
  };

  // 4. Dynamic Revisions Data
  const revisionItems = rawRevisions.length > 0 ? rawRevisions.map((rev: any) => ({
    id: rev.id || `rev-${rev.revisionNumber || 1}`,
    version: rev.revisionNumber || 1,
    createdAt: rev.createdAt ? new Date(rev.createdAt) : issueDate,
    createdBy: {
      id: rev.createdById || 'u1',
      name: rev.createdBy?.name || 'Studio Staff',
    },
    status: rev.status || 'Draft',
    isCurrent: (rev.revisionNumber || 1) === version,
    reason: rev.revisionReason || rev.revisionComment || `Commercial revision snapshot #${rev.revisionNumber || 1}`,
  })) : [
    {
      id: data.id,
      version: version,
      createdAt: issueDate,
      createdBy: { id: 'u1', name: 'Studio Staff' },
      status: data.status || 'Draft',
      isCurrent: true,
      reason: 'Initial proposal snapshot',
    }
  ];

  // 5. Dynamic Activity & Timeline
  const dynamicTimeline = [
    { id: '1', title: t('quotations.quotationCreated'), timestamp: issueDate, user: { name: data.createdBy?.name || 'System / Studio' } },
    ...(data.updatedAt && new Date(data.updatedAt).getTime() !== issueDate.getTime() ? [
      { id: '2', title: t('quotations.statusTransition', { status: translatedStatus }), status: data.status, timestamp: new Date(data.updatedAt) }
    ] : [])
  ];

  const dynamicActivities = [
    { 
      id: 'a-created', 
      type: 'status_change', 
      action: 'created quotation', 
      target: quoteNumber, 
      timestamp: issueDate, 
      actor: { id: 'sys', name: 'Studio System' } 
    },
    ...(data.status !== 'DRAFT' ? [{
      id: 'a-status',
      type: 'status_change',
      action: 'changed status to',
      target: data.status,
      timestamp: data.updatedAt ? new Date(data.updatedAt) : issueDate,
      actor: { id: 'sys', name: 'Authorized Staff' }
    }] : [])
  ];

  const dynamicAudit = [
    {
      id: 'au-created',
      entityId: data.id,
      entityType: 'quotation',
      action: 'create' as const,
      timestamp: issueDate,
      actor: { id: 'u1', name: data.createdBy?.name || 'Authorized User' },
      ipAddress: '127.0.0.1',
      diffs: [{ field: 'grandTotal', oldValue: 0, newValue: grandTotal }]
    }
  ];

  const dynamicFiles: FileRecord[] = [
    {
      id: `doc-${data.id}`,
      filename: `${quoteNumber}.pdf`,
      size: 1024 * 145,
      type: 'pdf',
      mimeType: 'application/pdf',
      url: `/sales/quotations/${data.id}/print`,
      state: 'Uploaded',
      uploadedAt: issueDate,
      uploadedBy: { id: 'u1', name: 'Pratima Studio' },
      version: version,
    }
  ];

  return (
    <EntityDetailPage
      header={{
        title: quoteNumber,
        subtitle: `${title} • ${customerName}`,
        breadcrumbs: t('quotations.breadcrumbs'),
        statusBadge: <StateBadge state={data.status} label={translatedStatus} />,
        primaryAction: (
          <div className="flex items-center gap-2">
            {canConfirmBooking && (
              <Button
                type="button"
                size="sm"
                onClick={() => setConfirmBookingOpen(true)}
                className="h-8 px-3.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <CalendarCheck2 className="h-3.5 w-3.5" />
                {t('quotations.confirmBooking')}
              </Button>
            )}
            {bookingId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => router.push(`/operations/bookings/${bookingId}`)}
                className="h-8 px-3.5 text-xs font-semibold text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:text-emerald-300 dark:border-emerald-800 flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {t('quotations.viewBooking')}
              </Button>
            )}
            {invoiceId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => router.push('/finance/invoices')}
                className="h-8 px-3.5 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                {t('quotations.viewInvoice', { code: data.invoice?.invoiceNumber || '' })}
              </Button>
            )}
            {!isLocked && (
              <ActionBar 
                primaryActions={[
                  { id: 'edit', label: t('quotations.editRevise'), onClick: handleEdit }
                ]} 
              />
            )}
          </div>
        ),
        secondaryActions: (
          <div className="flex items-center gap-2">
            <WhatsAppShareButton 
              quotation={{ ...data, quoteNumber, grandTotal, clientName: customerName, clientPhone: customerPhone }} 
              phone={customerPhone}
              size="sm" 
            />
            <ActionBar 
              secondaryActions={[
                { id: 'print', label: t('quotations.printSavePdf'), icon: <Printer className="h-4 w-4" />, onClick: handlePrint },
                { id: 'copy', label: t('quotations.copyPublicLink'), icon: <Copy className="h-4 w-4" />, onClick: handleCopyLink }
              ]} 
            />
          </div>
        )
      }}
      metadata={
        <div className="space-y-6">
          <WorkflowProgress steps={getWorkflowSteps(data.status)} />
          <EntitySummary
            items={[
              { id: 'total', title: t('quotations.grandTotal'), value: formatMoney(grandTotal, 'INR') },
              { id: 'advance', title: t('quotations.advanceDeposit'), value: formatMoney(advanceRequired, 'INR') },
              { id: 'valid', title: t('quotations.validUntil'), value: validUntil ? formatDate(validUntil, 'dd/MM/yyyy') : t('quotations.noExpiry') },
              { id: 'version', title: t('quotations.revision'), value: t('leads.revNumber', { num: version }) },
              { id: 'customer', title: t('quotations.customer'), value: customerName },
            ]}
          />
        </div>
      }
      sidebar={
        <EntitySidebar>
          <EntityInfoGrid title={t('quotations.statusTransitions')}>
            {isLocked ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-900 p-3 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                  <Lock className="h-3.5 w-3.5" />
                  <span>{t('quotations.quotationLockedStatus', { status: translatedStatus })}</span>
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  {t('quotations.lockedTransitionsDesc')}
                </p>
                {bookingId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => router.push(`/operations/bookings/${bookingId}`)}
                    className="w-full h-8 text-xs justify-start"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                    {t('quotations.openProject', { code: data.eventBooking?.bookingNumber || '' })}
                  </Button>
                )}
              </div>
            ) : (
              <StateTransitionMenu
                transitions={[
                  ...(canConfirmBooking ? [{
                    id: 'confirm-booking',
                    label: t('quotations.confirmBooking'),
                    icon: <CalendarCheck2 className="h-4 w-4 text-emerald-600" />,
                    onTransition: () => setConfirmBookingOpen(true),
                    variant: 'success' as const,
                    toState: 'Accepted',
                  }] : []),
                  ...(data.status !== 'SENT' ? [{ id: 'send', label: t('quotations.markSent'), icon: <Send className="h-4 w-4" />, onTransition: () => handleTransition('SENT'), toState: 'Sent' }] : []),
                  { id: 'approve', label: t('quotations.approve'), icon: <CheckCircle2 className="h-4 w-4" />, onTransition: () => handleTransition('APPROVED'), variant: 'success' as const, toState: 'Approved' },
                  ...(data.status !== 'REJECTED' ? [{ id: 'reject', label: t('quotations.reject'), icon: <XCircle className="h-4 w-4" />, onTransition: () => handleTransition('REJECTED'), variant: 'danger' as const, toState: 'Rejected' }] : []),
                ]}
              />
            )}
          </EntityInfoGrid>
          
          <EntityInfoGrid title={t('common.actions')}>
            <div className="flex flex-col gap-2 w-full">
              <WhatsAppShareButton 
                quotation={{ ...data, quoteNumber, grandTotal, clientName: customerName, clientPhone: customerPhone }}
                phone={customerPhone}
                className="w-full justify-start text-xs h-9" 
              />
              <ActionBar
                secondaryActions={[
                  { id: 'print-sidebar', label: t('quotations.printDownloadPdf'), icon: <Download className="h-4 w-4" />, onClick: handlePrint },
                  { id: 'copy-sidebar', label: t('quotations.copyPublicLink'), icon: <Copy className="h-4 w-4" />, onClick: handleCopyLink },
                ]}
                className="flex-col items-start w-full"
              />
            </div>
          </EntityInfoGrid>

          <EntityInfoGrid title={t('quotations.timeline')}>
            <EntityStatusTimeline events={dynamicTimeline} />
          </EntityInfoGrid>
        </EntitySidebar>
      }
    >
      <EntityTabs
        defaultTab="details"
        tabs={[
          {
            id: 'details',
            label: t('quotations.tabDetails'),
            icon: <FileText className="h-4 w-4" />,
            content: (
              <div className="space-y-6 mt-6">
                {/* 1-Click Revision Action Banner for REJECTED Quotations */}
                {data.status === 'REJECTED' && (
                  <div className="relative overflow-hidden rounded-2xl border-2 border-amber-300 bg-amber-50/90 dark:bg-amber-950/40 dark:border-amber-700/80 p-5 shadow-sm transition-all">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      {/* Left: Icon & Description */}
                      <div className="flex items-start gap-3.5 flex-1 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/60 border border-amber-300 dark:border-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                          <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                        </div>
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-base font-bold text-amber-950 dark:text-amber-100 tracking-tight">
                              {t('quotations.clientRequestedChanges')}
                            </h4>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-200/80 dark:bg-amber-900 text-amber-900 dark:text-amber-200">
                              {t('quotations.actionRequired')}
                            </span>
                          </div>
                          <p className="text-xs text-amber-800 dark:text-amber-300/90 leading-relaxed">
                            {t('quotations.clientRequestedDesc')}
                          </p>
                        </div>
                      </div>

                      {/* Right: Inline Actions */}
                      <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-amber-200 dark:border-amber-800">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleDeclineRequest}
                          disabled={isDeclining || isRevising}
                          className="h-9 px-3.5 text-xs font-semibold border-rose-300 text-rose-700 hover:bg-rose-50 hover:text-rose-800 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/60 transition-colors"
                        >
                          {isDeclining ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                              {t('quotations.declining')}
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5 mr-1.5 text-rose-600 dark:text-rose-400" />
                              {t('quotations.declineRequest')}
                            </>
                          )}
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          onClick={handleAcceptAndRevise}
                          disabled={isRevising || isDeclining}
                          className="h-9 px-4 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
                        >
                          {isRevising ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                              {t('quotations.creatingRevision')}
                            </>
                          ) : (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                              {t('quotations.acceptAndRevise')}
                            </>
                          )}
                        </Button>
                      </div>
                    </div>

                    {/* Dynamic Feedback Quote Box */}
                    <div className="mt-4 pt-3.5 border-t border-amber-200/80 dark:border-amber-800/80">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900/80 dark:text-amber-400 mb-1.5 flex items-center gap-1.5">
                        <span>{t('quotations.clientFeedbackNotes')}</span>
                      </p>
                      <div className="bg-white/95 dark:bg-slate-900/90 border border-amber-200/80 dark:border-amber-800 rounded-xl p-3 text-xs text-slate-800 dark:text-slate-200 font-medium leading-relaxed shadow-2xs whitespace-pre-wrap">
                        &ldquo;{rejectionReason}&rdquo;
                      </div>
                    </div>
                  </div>
                )}

                <EntityInfoGrid title={t('quotations.clientEventOverview')}>
                  <EntityMetadata
                    columns={2}
                    items={[
                      { id: 'qno', label: t('quotations.colQuoteNumber'), value: quoteNumber },
                      { id: 'cust', label: t('quotations.customer'), value: customerName },
                      { id: 'phone', label: t('common.phone'), value: customerPhone || 'N/A' },
                      { id: 'email', label: t('common.email'), value: customerEmail || 'N/A' },
                      { id: 'event', label: t('quotations.eventService'), value: eventType },
                      { id: 'issue', label: t('quotations.colIssueDate'), value: formatDate(issueDate, 'dd/MM/yyyy') },
                      { id: 'exp', label: t('quotations.validUntil'), value: validUntil ? formatDate(validUntil, 'dd/MM/yyyy') : t('quotations.noExpirySet') },
                      { id: 'comp', label: t('leads.companyLabel'), value: companyName || 'N/A' },
                    ]}
                  />
                </EntityInfoGrid>

                {data.notes && (
                  <EntityInfoGrid title={t('quotations.specialNotesTitle')}>
                    <div className="p-4 rounded-xl bg-muted/40 border text-xs sm:text-sm text-foreground leading-relaxed whitespace-pre-line flex items-start gap-3">
                      <FileText className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
                          {t('quotations.customerInstructions')}
                        </p>
                        <p className="text-slate-800 dark:text-slate-200">
                          {data.notes}
                        </p>
                      </div>
                    </div>
                  </EntityInfoGrid>
                )}

                <EntitySection title={t('quotations.commercialLineItems')}>
                  <div className="border rounded-xl p-4 sm:p-6 bg-card space-y-6 shadow-sm">
                    {isLumpSum && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                            {t('quotations.lumpSumMode')}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {t('quotations.lumpSumModeDesc')}
                          </span>
                        </div>
                      </div>
                    )}

                    {financialAnomaly.hasAnomaly && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <div>
                          <p className="font-semibold">{t('quotations.anomalyTitle')}</p>
                          <p className="mt-0.5 opacity-90">{financialAnomaly.reason}</p>
                        </div>
                      </div>
                    )}

                    {items.length === 0 ? (
                      <div className="py-6 text-center text-sm text-muted-foreground italic">
                        {t('quotations.noLineItems')}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                          <thead className="text-xs uppercase bg-muted/60 text-muted-foreground border-b">
                            <tr>
                              <th className="py-2.5 px-3">{t('quotations.colItemService')}</th>
                              <th className="py-2.5 px-3 text-center">{t('quotations.colQty')}</th>
                              <th className="py-2.5 px-3 text-right">{t('quotations.colUnitPrice')}</th>
                              <th className="py-2.5 px-3 text-right">{t('quotations.colTax')}</th>
                              <th className="py-2.5 px-3 text-right">{t('quotations.colTotal')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {items.map((item: any, idx: number) => {
                              const unitPrice = Number(item.unitPrice || 0);
                              const qty = Number(item.quantity || 1);
                              const total = Number(item.calculatedTotal || item.total || (unitPrice * qty));
                              const tax = Number(item.calculatedTaxAmount || item.tax || 0);
                              return (
                                <tr key={item.id || idx} className="hover:bg-muted/20 transition-colors">
                                  <td className="py-3 px-3">
                                    <div className="font-semibold text-foreground">
                                      {item.itemName || item.productName || item.package?.name || `Package Service #${idx + 1}`}
                                    </div>
                                    {item.description && (
                                      <div className="text-xs text-muted-foreground mt-0.5">{item.description}</div>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 text-center font-mono">{qty}</td>
                                  <td className="py-3 px-3 text-right font-mono">
                                    {isLumpSum ? (
                                      <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">{t('quotations.included')}</Badge>
                                    ) : formatMoney(unitPrice, 'INR')}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono text-muted-foreground">
                                    {isLumpSum ? (
                                      <span className="text-xs">{t('quotations.included')}</span>
                                    ) : (tax > 0 ? `+${formatMoney(tax, 'INR')}` : '₹0.00')}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono font-bold text-foreground">
                                    {isLumpSum ? (
                                      <Badge variant="secondary" className="text-[11px] bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300">{t('quotations.included')}</Badge>
                                    ) : formatMoney(total, 'INR')}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <PricingSummary
                      subtotal={subtotal}
                      totalDiscount={totalDiscount}
                      totalTax={totalTax}
                      roundOff={roundOff}
                      grandTotal={grandTotal}
                      pricingMode={pricingMode}
                      currency="INR"
                      subtotalLabel={isLumpSum ? t('quotations.packageAmountLumpSum') : t('quotations.subtotalLabel')}
                      discountLabel={t('quotations.colDiscount')}
                      taxableValueLabel={t('quotations.taxableValue')}
                      taxLabel={t('quotations.colTax')}
                      roundOffLabel={t('quotations.roundOffLabel')}
                      totalLabel={isLumpSum ? t('quotations.packageTotal') : t('quotations.colTotal')}
                    />
                  </div>
                </EntitySection>
              </div>
            )
          },
          {
            id: 'revisions',
            label: t('quotations.tabRevisions'),
            icon: <History className="h-4 w-4" />,
            content: (
              <div className="space-y-6 mt-6">
                <RevisionList 
                  revisions={revisionItems}
                  onView={(id) => handlePrint()}
                  onRestore={(id) => console.log('restore', id)}
                />
              </div>
            )
          },
          {
            id: 'terms',
            label: t('quotations.tabTerms'),
            content: (
              <div className="space-y-6 mt-6">
                <EntityInfoGrid title={t('quotations.standardTermsTitle')}>
                  <div className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line p-4 rounded-lg bg-muted/40 border">
                    {data.terms || data.termsAndConditions || data.acceptanceTerms || t('quotations.standardTermsFallback')}
                  </div>
                </EntityInfoGrid>
              </div>
            )
          },
          {
            id: 'files',
            label: t('quotations.tabFiles'),
            icon: <Paperclip className="h-4 w-4" />,
            content: (
              <div className="space-y-6 mt-6">
                <FileGrid 
                  files={dynamicFiles} 
                  onPreview={(f) => handlePrint()}
                  onDownload={(f) => handlePrint()}
                  onDelete={() => {}}
                />
              </div>
            )
          },
          {
            id: 'activity',
            label: t('quotations.tabActivity'),
            icon: <Activity className="h-4 w-4" />,
            content: (
              <div className="space-y-6 mt-6">
                <ActivityFeed activities={dynamicActivities} />
              </div>
            )
          },
          {
            id: 'audit',
            label: t('quotations.tabAudit'),
            icon: <Shield className="h-4 w-4" />,
            content: (
              <div className="space-y-6 mt-6">
                <AuditHistory records={dynamicAudit} />
              </div>
            )
          }
        ]}
      />

      {previewFile && (
        <FilePreviewDialog
          open={!!previewFile}
          onOpenChange={(open) => !open && setPreviewFile(null)}
          url={previewFile.url}
          type={previewFile.type}
          filename={previewFile.filename}
        />
      )}

      <ConfirmBookingModal
        isOpen={confirmBookingOpen}
        onClose={() => setConfirmBookingOpen(false)}
        quotation={{
          id: data.id,
          quoteNumber,
          quotationNumber: quoteNumber,
          grandTotal,
          totalAmount: grandTotal,
          subtotal,
          advanceRequired,
          customerName,
          clientName: customerName,
          customerPhone,
          title,
          lead: data.lead,
          functions: data.functions || [],
        }}
        onSuccess={() => {
          router.refresh();
        }}
      />
    </EntityDetailPage>
  );
}

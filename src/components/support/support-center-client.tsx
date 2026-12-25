'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  LifeBuoy,
  Bug,
  Ticket,
  BookOpen,
  Search,
  ChevronDown,
  ChevronUp,
  Send,
  CheckCircle2,
  ExternalLink,
  Mail,
  MessageCircle,
  Video,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  createSupportTicketAction,
  type SupportTicketSummary,
} from '@/actions/support.actions';
import {
  SUPPORT_CATEGORIES,
  SUPPORT_CONFIG,
  SUPPORT_FAQS,
  SUPPORT_SEVERITIES,
  SUPPORT_VIDEO_GUIDES,
  buildSupportWhatsAppHref,
} from '@/config/support';
import { useTranslation } from '@/providers/i18n-context';
import { isValidSafeHttpsUrl } from '@/lib/validations/support.schema';

interface SupportCenterClientProps {
  initialTickets: SupportTicketSummary[];
  initialTab: 'report' | 'tickets' | 'faq';
  initialPageUrl: string;
  initialErrorRef: string;
  studioName: string;
}

const STATUS_BADGE_MAP: Record<string, string> = {
  OPEN: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  IN_PROGRESS: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  RESOLVED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  CLOSED: 'bg-muted text-muted-foreground border-border',
};

const SEVERITY_BADGE_MAP: Record<string, string> = {
  LOW: 'bg-muted text-muted-foreground border-border',
  MEDIUM: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
  HIGH: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
  CRITICAL: 'bg-destructive/15 text-destructive border-destructive/30',
};

export function SupportCenterClient({
  initialTickets,
  initialTab,
  initialPageUrl,
  initialErrorRef,
  studioName,
}: SupportCenterClientProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<'report' | 'tickets' | 'faq'>(initialTab);
  const [tickets, setTickets] = useState<SupportTicketSummary[]>(initialTickets);

  // Report form state
  const [category, setCategory] = useState<'BUG' | 'BILLING' | 'FEATURE' | 'STORAGE' | 'OTHER'>('BUG');
  const [severity, setSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>(
    initialErrorRef ? 'HIGH' : 'MEDIUM'
  );
  const [subject, setSubject] = useState(
    initialErrorRef ? t('support.prefillCrashSubject', { ref: initialErrorRef }) : ''
  );
  const [description, setDescription] = useState('');
  const [pageUrl, setPageUrl] = useState(initialPageUrl);
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [errorRef, setErrorRef] = useState(initialErrorRef);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<{
    ticketNumber: string;
    whatsappHref?: string | null;
  } | null>(null);

  // FAQ search & accordion state
  const [faqQuery, setFaqQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(SUPPORT_FAQS[0]?.id ?? null);

  const directWhatsAppHref = useMemo(
    () =>
      buildSupportWhatsAppHref(
        `Hi FRAMIQ Support, I need assistance for ${studioName}.`
      ),
    [studioName]
  );

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return SUPPORT_FAQS;
    return SUPPORT_FAQS.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [faqQuery]);

  const filteredGuides = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return SUPPORT_VIDEO_GUIDES;
    return SUPPORT_VIDEO_GUIDES.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [faqQuery]);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setSubmittedTicket(null);

    startTransition(async () => {
      const res = await createSupportTicketAction({
        category,
        severity,
        subject,
        description,
        pageUrl,
        screenshotUrl,
        errorRef,
      });

      if (!res.success || !res.ticket) {
        setFormError(res.error || t('support.submitFailedError'));
        toast.error(res.error || t('support.submitFailedError'));
        return;
      }

      const newEntry: SupportTicketSummary = {
        id: res.ticket.id,
        ticketNumber: res.ticket.ticketNumber,
        category,
        severity,
        status: res.ticket.status,
        subject: subject.trim(),
        description: description.trim(),
        pageUrl: pageUrl.trim() || null,
        screenshotUrl: screenshotUrl.trim() || null,
        errorRef: errorRef.trim() || null,
        adminNotes: null,
        userName: null,
        userEmail: null,
        createdAt: res.ticket.createdAt,
        updatedAt: res.ticket.createdAt,
      };

      setTickets((prev) => [newEntry, ...prev]);
      setSubmittedTicket({
        ticketNumber: res.ticket.ticketNumber,
        whatsappHref: res.whatsappHref,
      });
      setSubject('');
      setDescription('');
      setScreenshotUrl('');
      setErrorRef('');
      toast.success(t('support.toastSubmitted', { number: res.ticket.ticketNumber }));
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-border pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <LifeBuoy className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {t('support.pageTitle')}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t('support.pageSubtitle')}
              </p>
            </div>
          </div>
        </div>

        {(SUPPORT_CONFIG.email || directWhatsAppHref) && (
          <div className="flex flex-wrap items-center gap-2">
            {SUPPORT_CONFIG.email && (
              <a
                href={`mailto:${SUPPORT_CONFIG.email}?subject=${encodeURIComponent(
                  `FRAMIQ Support — ${studioName}`
                )}`}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted transition-colors"
              >
                <Mail className="h-3.5 w-3.5 text-primary" />
                {SUPPORT_CONFIG.email}
              </a>
            )}
            {directWhatsAppHref && (
              <a
                href={directWhatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {t('support.whatsappSupportBtn')}
              </a>
            )}
          </div>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={activeTab === 'report' ? 'default' : 'outline'}
          onClick={() => setActiveTab('report')}
          className="gap-2"
        >
          <Bug className="h-4 w-4" />
          {t('support.tabReport')}
        </Button>
        <Button
          type="button"
          variant={activeTab === 'tickets' ? 'default' : 'outline'}
          onClick={() => setActiveTab('tickets')}
          className="gap-2"
        >
          <Ticket className="h-4 w-4" />
          {t('support.tabMyTickets')}
          <Badge variant="secondary" className="ml-0.5 text-[11px] px-1.5 py-0">
            {tickets.length}
          </Badge>
        </Button>
        <Button
          type="button"
          variant={activeTab === 'faq' ? 'default' : 'outline'}
          onClick={() => setActiveTab('faq')}
          className="gap-2"
        >
          <BookOpen className="h-4 w-4" />
          {t('support.tabFaqGuides')}
        </Button>
      </div>

      {/* TAB 1: REPORT A PROBLEM */}
      {activeTab === 'report' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-lg">{t('support.reportCardTitle')}</CardTitle>
              <CardDescription>
                {t('support.reportCardDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {submittedTicket && (
                <div className="mb-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-foreground">
                        {t('support.ticketCreatedTitle', { number: submittedTicket.ticketNumber })}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t('support.ticketCreatedDesc')}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pl-7">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setActiveTab('tickets')}
                    >
                      {t('support.viewInMyTicketsBtn')}
                    </Button>
                    {submittedTicket.whatsappHref && (
                      <a
                        href={submittedTicket.whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        {t('support.sendTicketWhatsAppBtn')}
                      </a>
                    )}
                  </div>
                </div>
              )}

              {formError && (
                <div className="mb-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="support-category"
                      className="text-xs font-medium text-foreground"
                    >
                      {t('support.categoryLabel')}
                    </label>
                    <select
                      id="support-category"
                      value={category}
                      onChange={(e) =>
                        setCategory(
                          e.target.value as 'BUG' | 'BILLING' | 'FEATURE' | 'STORAGE' | 'OTHER'
                        )
                      }
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      {SUPPORT_CATEGORIES.map((item) => (
                        <option key={item.value} value={item.value}>
                          {t(`support.categories.${item.value}`)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="support-severity"
                      className="text-xs font-medium text-foreground"
                    >
                      {t('support.severityLabel')}
                    </label>
                    <select
                      id="support-severity"
                      value={severity}
                      onChange={(e) =>
                        setSeverity(
                          e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
                        )
                      }
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      {SUPPORT_SEVERITIES.map((item) => (
                        <option key={item.value} value={item.value}>
                          {t(`support.severities.${item.value}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="support-subject"
                    className="text-xs font-medium text-foreground"
                  >
                    {t('support.subjectLabel')}
                  </label>
                  <Input
                    id="support-subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={t('support.subjectPlaceholder')}
                    maxLength={160}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="support-description"
                    className="text-xs font-medium text-foreground"
                  >
                    {t('support.descriptionLabel')}
                  </label>
                  <Textarea
                    id="support-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t('support.descriptionPlaceholder')}
                    rows={5}
                    maxLength={4000}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="support-page-url"
                      className="text-xs font-medium text-foreground"
                    >
                      {t('support.pageUrlLabel')}
                    </label>
                    <Input
                      id="support-page-url"
                      value={pageUrl}
                      onChange={(e) => setPageUrl(e.target.value)}
                      placeholder={t('support.pageUrlPlaceholder')}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="support-error-ref"
                      className="text-xs font-medium text-foreground"
                    >
                      {t('support.errorRefLabel')}
                    </label>
                    <Input
                      id="support-error-ref"
                      value={errorRef}
                      onChange={(e) => setErrorRef(e.target.value)}
                      placeholder={t('support.errorRefPlaceholder')}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="support-screenshot-url"
                    className="text-xs font-medium text-foreground"
                  >
                    {t('support.screenshotUrlLabel')}
                  </label>
                  <Input
                    id="support-screenshot-url"
                    type="url"
                    value={screenshotUrl}
                    onChange={(e) => setScreenshotUrl(e.target.value)}
                    placeholder={t('support.screenshotUrlPlaceholder')}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {t('support.screenshotHint')}
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-end gap-3">
                  <Button type="submit" disabled={isPending} className="gap-2">
                    <Send className="h-4 w-4" />
                    {isPending ? t('support.submitting') : t('support.submitTicketBtn')}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{t('support.beforeSubmitTitle')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-muted-foreground">
                <p>
                  <strong className="text-foreground">{t('support.beforeSubmitTip1Title')}</strong>{' '}
                  {t('support.beforeSubmitTip1Desc')}
                </p>
                <p>
                  <strong className="text-foreground">{t('support.beforeSubmitTip2Title')}</strong>{' '}
                  {t('support.beforeSubmitTip2Desc')}
                </p>
                <p>
                  <strong className="text-foreground">{t('support.beforeSubmitTip3Title')}</strong>{' '}
                  {t('support.beforeSubmitTip3Desc')}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full mt-1"
                  onClick={() => setActiveTab('faq')}
                >
                  {t('support.browseFaqBtn')}
                </Button>
              </CardContent>
            </Card>

            {!SUPPORT_CONFIG.email && !directWhatsAppHref && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{t('support.trackedQueueTitle')}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {t('support.trackedQueueDesc')}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MY TICKETS */}
      {activeTab === 'tickets' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle className="text-lg">{t('support.myTicketsTitle')}</CardTitle>
              <CardDescription>
                {t('support.myTicketsDesc', { studio: studioName })}
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setActiveTab('report')}
            >
              {t('support.newTicketBtn')}
            </Button>
          </CardHeader>
          <CardContent>
            {tickets.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <Ticket className="h-9 w-9 mx-auto text-muted-foreground/60" />
                <p className="text-sm font-medium text-foreground">{t('support.noTicketsTitle')}</p>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  {t('support.noTicketsDesc')}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveTab('report')}
                >
                  {t('support.tabReport')}
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {tickets.map((ticket) => {
                  const statusLabel =
                    ticket.status === 'OPEN' ||
                    ticket.status === 'IN_PROGRESS' ||
                    ticket.status === 'RESOLVED' ||
                    ticket.status === 'CLOSED'
                      ? t(`support.statuses.${ticket.status}`)
                      : ticket.status.replace('_', ' ');
                  const severityLabel =
                    ticket.severity === 'LOW' ||
                    ticket.severity === 'MEDIUM' ||
                    ticket.severity === 'HIGH' ||
                    ticket.severity === 'CRITICAL'
                      ? t(`support.severities.${ticket.severity}`).split(' — ')[0]
                      : ticket.severity;
                  const categoryLabel =
                    ticket.category === 'BUG' ||
                    ticket.category === 'STORAGE' ||
                    ticket.category === 'BILLING' ||
                    ticket.category === 'FEATURE' ||
                    ticket.category === 'OTHER'
                      ? t(`support.categories.${ticket.category}`)
                      : ticket.category;

                  return (
                  <div
                    key={ticket.id}
                    className="rounded-xl border border-border bg-background/60 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">
                          {ticket.ticketNumber}
                        </span>
                        <Badge
                          variant="outline"
                          className={
                            STATUS_BADGE_MAP[ticket.status] || STATUS_BADGE_MAP.OPEN
                          }
                        >
                          {statusLabel}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={
                            SEVERITY_BADGE_MAP[ticket.severity] || SEVERITY_BADGE_MAP.MEDIUM
                          }
                        >
                          {severityLabel}
                        </Badge>
                        <Badge variant="secondary" className="text-[11px]">
                          {categoryLabel}
                        </Badge>
                        {ticket.errorRef && (
                          <span className="font-mono text-[11px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                            {ticket.errorRef}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {new Date(ticket.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-foreground">{ticket.subject}</h3>
                      <p className="text-xs text-muted-foreground mt-1 whitespace-pre-line line-clamp-3">
                        {ticket.description}
                      </p>
                    </div>

                    {(ticket.pageUrl || ticket.screenshotUrl) && (
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground pt-1">
                        {ticket.pageUrl && <span>{t('support.screenPrefix', { url: ticket.pageUrl })}</span>}
                        {ticket.screenshotUrl &&
                          isValidSafeHttpsUrl(ticket.screenshotUrl) && (
                            <a
                              href={ticket.screenshotUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-primary hover:underline"
                            >
                              {t('support.viewScreenshotLink')}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                      </div>
                    )}

                    {ticket.adminNotes && (
                      <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs">
                        <span className="font-semibold text-foreground">{t('support.supportUpdatePrefix')} </span>
                        <span className="text-muted-foreground">{ticket.adminNotes}</span>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: FAQ & GUIDES */}
      {activeTab === 'faq' && (
        <div className="space-y-6">
          <div className="relative max-w-md">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={faqQuery}
              onChange={(e) => setFaqQuery(e.target.value)}
              placeholder={t('support.faqSearchPlaceholder')}
              className="pl-9"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-lg">{t('support.faqTitle')}</CardTitle>
                <CardDescription>
                  {t('support.faqDesc')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {filteredFaqs.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">
                    {t('support.noFaqMatches')}
                  </p>
                ) : (
                  filteredFaqs.map((faq) => {
                    const isOpen = openFaqId === faq.id;
                    return (
                      <div
                        key={faq.id}
                        className="rounded-xl border border-border overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left bg-card hover:bg-muted/50 transition-colors"
                        >
                          <div className="space-y-0.5">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                              {faq.category}
                            </span>
                            <p className="text-sm font-medium text-foreground">{faq.question}</p>
                          </div>
                          {isOpen ? (
                            <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                        </button>
                        {isOpen && (
                          <div className="px-4 py-3 border-t border-border bg-muted/20 text-xs leading-relaxed text-muted-foreground">
                            {faq.answer}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Video className="h-4 w-4 text-primary" />
                  {t('support.guidesTitle')}
                </CardTitle>
                <CardDescription>
                  {t('support.guidesDesc')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {filteredGuides.map((guide) => {
                  const hasValidVideo =
                    typeof guide.videoUrl === 'string' && isValidSafeHttpsUrl(guide.videoUrl);
                  return (
                    <div
                      key={guide.id}
                      className="rounded-xl border border-border p-3.5 space-y-2 bg-background/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="secondary" className="text-[10px]">
                          {guide.category}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground">{guide.duration}</span>
                      </div>
                      <h4 className="text-sm font-semibold text-foreground leading-snug">
                        {guide.title}
                      </h4>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {guide.description}
                      </p>
                      {hasValidVideo ? (
                        <a
                          href={guide.videoUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline pt-1"
                        >
                          {t('support.watchGuideLink')}
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <Badge variant="outline" className="text-[11px] text-muted-foreground">
                          {t('support.videoComingSoon')}
                        </Badge>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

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
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<'report' | 'tickets' | 'faq'>(initialTab);
  const [tickets, setTickets] = useState<SupportTicketSummary[]>(initialTickets);

  // Report form state
  const [category, setCategory] = useState<'BUG' | 'BILLING' | 'FEATURE' | 'STORAGE' | 'OTHER'>('BUG');
  const [severity, setSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>(
    initialErrorRef ? 'HIGH' : 'MEDIUM'
  );
  const [subject, setSubject] = useState(
    initialErrorRef ? `Unexpected screen error (${initialErrorRef})` : ''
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
        setFormError(res.error || 'Could not submit your ticket.');
        toast.error(res.error || 'Could not submit your ticket.');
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
      toast.success(`Support ticket ${res.ticket.ticketNumber} submitted.`);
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
                Help &amp; Support Center
              </h1>
              <p className="text-sm text-muted-foreground">
                Report issues, check studio ticket updates, or browse quick FRAMIQ workflow guides.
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
                WhatsApp Support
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
          Report a Problem
        </Button>
        <Button
          type="button"
          variant={activeTab === 'tickets' ? 'default' : 'outline'}
          onClick={() => setActiveTab('tickets')}
          className="gap-2"
        >
          <Ticket className="h-4 w-4" />
          My Tickets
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
          FAQ &amp; Guides
        </Button>
      </div>

      {/* TAB 1: REPORT A PROBLEM */}
      {activeTab === 'report' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-lg">Log a Support Request</CardTitle>
              <CardDescription>
                Include the screen you were on and what happened so our team can resolve it fast.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {submittedTicket && (
                <div className="mb-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-foreground">
                        Ticket {submittedTicket.ticketNumber} created
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Your studio request is logged and tracked in My Tickets.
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
                      View in My Tickets
                    </Button>
                    {submittedTicket.whatsappHref && (
                      <a
                        href={submittedTicket.whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Send Ticket Details on WhatsApp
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
                      Category *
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
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="support-severity"
                      className="text-xs font-medium text-foreground"
                    >
                      Impact / Severity *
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
                          {item.label}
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
                    Subject *
                  </label>
                  <Input
                    id="support-subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g., Unable to sync Google Drive proofing folder on BKG-0004"
                    maxLength={160}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="support-description"
                    className="text-xs font-medium text-foreground"
                  >
                    What happened &amp; steps to reproduce *
                  </label>
                  <Textarea
                    id="support-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tell us what you clicked, what you expected, and any error message shown..."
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
                      Page / Screen Path (Optional)
                    </label>
                    <Input
                      id="support-page-url"
                      value={pageUrl}
                      onChange={(e) => setPageUrl(e.target.value)}
                      placeholder="/operations/bookings/..."
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="support-error-ref"
                      className="text-xs font-medium text-foreground"
                    >
                      Error Reference Code (Optional)
                    </label>
                    <Input
                      id="support-error-ref"
                      value={errorRef}
                      onChange={(e) => setErrorRef(e.target.value)}
                      placeholder="ERR-XXXXXX (auto-filled from crash screen)"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="support-screenshot-url"
                    className="text-xs font-medium text-foreground"
                  >
                    Screenshot Link (Optional HTTPS URL)
                  </label>
                  <Input
                    id="support-screenshot-url"
                    type="url"
                    value={screenshotUrl}
                    onChange={(e) => setScreenshotUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/... (share link)"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    To keep your studio workspace fast, paste a shareable https:// screenshot link
                    (such as Google Drive or Loom) instead of uploading large files.
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-end gap-3">
                  <Button type="submit" disabled={isPending} className="gap-2">
                    <Send className="h-4 w-4" />
                    {isPending ? 'Submitting...' : 'Submit Support Ticket'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Before You Submit</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-muted-foreground">
                <p>
                  <strong className="text-foreground">1. Booking / Crew updates:</strong> Check{' '}
                  <span className="font-medium text-foreground">Bookings &amp; Projects -&gt; Manage Project</span>{' '}
                  for venues, call times, raw backups, and Client Portal PIN resets.
                </p>
                <p>
                  <strong className="text-foreground">2. Cloud Storage (BYOS):</strong> Test your
                  Google Drive, S3, or R2 connection inside{' '}
                  <span className="font-medium text-foreground">Settings -&gt; Cloud Storage</span>.
                </p>
                <p>
                  <strong className="text-foreground">3. Quick guides:</strong> Many daily studio
                  questions are answered immediately in the FAQ tab.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full mt-1"
                  onClick={() => setActiveTab('faq')}
                >
                  Browse FAQ &amp; Guides
                </Button>
              </CardContent>
            </Card>

            {!SUPPORT_CONFIG.email && !directWhatsAppHref && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Tracked In-App Queue</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Every ticket submitted here is linked directly to your studio account and visible
                  with status updates in the <strong>My Tickets</strong> tab.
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
              <CardTitle className="text-lg">Studio Support Tickets</CardTitle>
              <CardDescription>
                Showing support requests logged by {studioName}.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setActiveTab('report')}
            >
              + New Ticket
            </Button>
          </CardHeader>
          <CardContent>
            {tickets.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <Ticket className="h-9 w-9 mx-auto text-muted-foreground/60" />
                <p className="text-sm font-medium text-foreground">No support tickets yet</p>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  If you encounter an error or need workflow help, submit a ticket and track its
                  progress here.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveTab('report')}
                >
                  Report a Problem
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {tickets.map((ticket) => (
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
                          {ticket.status.replace('_', ' ')}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={
                            SEVERITY_BADGE_MAP[ticket.severity] || SEVERITY_BADGE_MAP.MEDIUM
                          }
                        >
                          {ticket.severity}
                        </Badge>
                        <Badge variant="secondary" className="text-[11px]">
                          {ticket.category}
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
                        {ticket.pageUrl && <span>Screen: {ticket.pageUrl}</span>}
                        {ticket.screenshotUrl &&
                          isValidSafeHttpsUrl(ticket.screenshotUrl) && (
                            <a
                              href={ticket.screenshotUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-primary hover:underline"
                            >
                              View Screenshot
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                      </div>
                    )}

                    {ticket.adminNotes && (
                      <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs">
                        <span className="font-semibold text-foreground">Support Update: </span>
                        <span className="text-muted-foreground">{ticket.adminNotes}</span>
                      </div>
                    )}
                  </div>
                ))}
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
              placeholder="Search FAQs and guides (e.g., BYOS, Lump-Sum, UPI, PIN)..."
              className="pl-9"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-lg">Frequently Asked Questions</CardTitle>
                <CardDescription>
                  Quick answers for studio owners, sales coordinators, and production teams.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {filteredFaqs.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">
                    No matching FAQs found. Try another keyword or submit a support ticket.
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
                  Video Walkthroughs
                </CardTitle>
                <CardDescription>
                  Step-by-step studio workflow walkthroughs.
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
                          Watch Guide
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <Badge variant="outline" className="text-[11px] text-muted-foreground">
                          Video coming soon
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

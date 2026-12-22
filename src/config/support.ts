export interface SupportFaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface SupportVideoGuide {
  id: string;
  title: string;
  description: string;
  duration: string;
  category: string;
  videoUrl: string | null;
}

export const SUPPORT_CONFIG = {
  email: (process.env.NEXT_PUBLIC_SUPPORT_EMAIL || '').trim(),
  whatsappRaw: (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '').trim(),
} as const;

export function getSupportWhatsAppDigits(): string {
  return SUPPORT_CONFIG.whatsappRaw.replace(/\D/g, '');
}

export function buildSupportWhatsAppHref(message: string): string | null {
  const digits = getSupportWhatsAppDigits();
  if (!digits || digits.length < 8) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function getSupportReportUrl(params?: { url?: string; ref?: string }): string {
  const search = new URLSearchParams({ tab: 'report' });
  if (params?.url) search.set('url', params.url);
  if (params?.ref) search.set('ref', params.ref);
  return `/support?${search.toString()}`;
}

export const SUPPORT_CATEGORIES = [
  { value: 'BUG', label: 'Bug / Something Broken' },
  { value: 'STORAGE', label: 'Google Drive / S3 / R2 Storage' },
  { value: 'BILLING', label: 'Payments, Invoices & GST' },
  { value: 'FEATURE', label: 'Feature Request / Workflow Help' },
  { value: 'OTHER', label: 'Other Question' },
] as const;

export const SUPPORT_SEVERITIES = [
  { value: 'LOW', label: 'Low — Minor question or cosmetic issue' },
  { value: 'MEDIUM', label: 'Medium — Workaround exists' },
  { value: 'HIGH', label: 'High — Blocking a team task' },
  { value: 'CRITICAL', label: 'Critical — Studio operations halted' },
] as const;

export const SUPPORT_FAQS: SupportFaqItem[] = [
  {
    id: 'faq-storefront-gmb',
    category: 'Storefront & GMB',
    question: 'How do I customize my public Storefront and sync Google Business photos?',
    answer:
      'Go to Settings -> Storefront Builder to pick your studio theme, accent color, hero photos (from your Google Business Profile, connected BYOS storage, or an HTTPS URL), and Commitment Tenets. To update your Google reviews and Moments gallery, go to Settings -> Studio Profile & GMB and click Sync GMB Photos Now.',
  },
  {
    id: 'faq-inquiries-leads',
    category: 'Inquiries & Leads',
    question: 'Why do Storefront inquiries appear in Inquiries instead of Customers?',
    answer:
      'New inquiries from your public storefront, WhatsApp links, and Instagram/Facebook ads land in Inquiries first so your main Customer directory stays clean. Click Confirm & Convert to Lead when genuine, log follow-ups, and once a Quotation is accepted or a Direct Booking is created, the client automatically unlocks in Customers & Client Portal.',
  },
  {
    id: 'faq-quotations-modes',
    category: 'Quotations',
    question: 'What is the difference between Item-Wise and Lump-Sum quotations?',
    answer:
      'In Item-Wise mode, each deliverable carries its own quantity and rate, and FRAMIQ sums them into the total. In Lump-Sum mode, deliverables list quantities/scopes without individual rates and you enter a single agreed Package Price — preventing accidental zero or inflated subtotals.',
  },
  {
    id: 'faq-bookings-manage-project',
    category: 'Projects & Dispatch',
    question: 'Where do I assign photographers, freelancers, call times, and Google Maps venue links?',
    answer:
      'Open Bookings & Projects -> click Manage Project on any confirmed booking. Inside the Shoot & Crew tab, you can edit each Sub-Event venue, Google Maps pin, Call Time, Pack-up Time, optional Event/Muhurat time, assign In-House Staff or Freelancers, and send WhatsApp Call Sheets.',
  },
  {
    id: 'faq-raw-backup-payout',
    category: 'Payouts & Raw Backup',
    question: 'How do Freelancer payouts unlock after a shoot?',
    answer:
      'Open Manage Project -> Raw Data & Backup (or Finance -> Crew Payouts), confirm raw footage/photo card backup is ingested and verified, and mark the shoot eligible for payout. FRAMIQ prevents duplicate payouts across sub-events and tracks bank/UPI details saved on the Freelancer profile.',
  },
  {
    id: 'faq-byos-selections',
    category: 'Cloud Storage & Proofing',
    question: 'How does Photo Proofing work without storing photos on FRAMIQ servers?',
    answer:
      'Connect your own Google Drive, AWS S3, or Cloudflare R2 bucket in Settings -> Cloud Storage (BYOS). When you upload wedding folders in Manage Project -> Photo Proofing (or Photo Proofing in the sidebar), files stream directly to your own cloud storage and generate a clean Client Portal proofing link.',
  },
  {
    id: 'faq-payments-upi',
    category: 'Payments & Invoices',
    question: 'How do clients see my studio Bank Details and UPI QR code on Quotes & Invoices?',
    answer:
      'Save your studio Account Name, Account Number, IFSC, Bank Name, and UPI ID once inside Settings -> Bank & UPI Details. FRAMIQ automatically generates a dynamic UPI QR code on Quotations, Invoices, and the Client Portal.',
  },
  {
    id: 'faq-client-portal',
    category: 'Client Portal',
    question: 'My client forgot their Client Portal PIN or gets a login error — how do I help?',
    answer:
      'Open the booking -> Manage Project -> Overview tab (or the Customer 360 profile) and click Reset & Share Portal PIN via WhatsApp. Note that Client Portal access only unlocks after a booking is confirmed.',
  },
  {
    id: 'faq-team-freelancers',
    category: 'Team & Roles',
    question: 'Should I add external wedding freelancers under Settings -> Team?',
    answer:
      'No. Settings -> Team is strictly for in-house studio employees who need ERP logins and role permissions. External freelancers (candid photographers, drone pilots, editors) can be added directly from Operations -> Bookings & Projects -> Manage Project without creating login accounts.',
  },
];

export const SUPPORT_VIDEO_GUIDES: SupportVideoGuide[] = [
  {
    id: 'vid-5-stage-flow',
    title: '5-Stage Studio Lifecycle: Storefront Inquiry to Booked Project',
    description: 'Walk through capturing leads, sending Lump-Sum/Item-Wise quotes, recording advance payment, and unlocking the project command center.',
    duration: '4 min',
    category: 'Getting Started',
    videoUrl: null,
  },
  {
    id: 'vid-byos-drive',
    title: 'Connecting Google Drive / S3 / R2 (BYOS) & Folder Proofing',
    description: 'Connect your studio Google Drive or R2 bucket in 2 minutes and upload nested wedding folders straight to the Client Portal.',
    duration: '3 min',
    category: 'Cloud Storage',
    videoUrl: null,
  },
  {
    id: 'vid-crew-callsheet',
    title: 'Sub-Event Venues, Google Maps Pins, Crew Dispatch & Call Sheets',
    description: 'Set Call Times, assign freelancers, detect schedule clashes, and trigger one-click WhatsApp Call Sheets.',
    duration: '3 min',
    category: 'Operations',
    videoUrl: null,
  },
  {
    id: 'vid-payments-payouts',
    title: 'Studio UPI/Bank Setup, Client Installments & Freelancer Payouts',
    description: 'Configure your receiving UPI ID, collect invoice payments, verify raw backups, and settle crew payouts cleanly.',
    duration: '4 min',
    category: 'Finance',
    videoUrl: null,
  },
];

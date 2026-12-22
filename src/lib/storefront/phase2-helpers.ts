import type { GmbReview } from '@/services/marketing/gmb.service';
import type {
  StorefrontFaqItem,
  StorefrontTestimonial,
} from '@/lib/validations/storefront-config.schema';

export const STOREFRONT_EVENT_TYPE_OPTIONS = [
  'Wedding',
  'Pre-Wedding',
  'Engagement',
  'Maternity & Newborn',
  'Birthday & Family',
  'Corporate Event',
  'Fashion / Commercial Shoot',
  'Other',
] as const;

export interface MappedServiceEventType {
  eventType: (typeof STOREFRONT_EVENT_TYPE_OPTIONS)[number];
  otherEventType: string;
}

/**
 * Deterministically maps a package category/title to the matching public
 * Inquiry Form Event Type without wiping other typed form fields.
 */
export function mapServiceToEventType(
  categoryName?: string | null,
  packageName?: string | null
): MappedServiceEventType {
  const combined = `${categoryName ?? ''} ${packageName ?? ''}`.trim().toLowerCase();

  if (!combined) {
    return { eventType: 'Wedding', otherEventType: '' };
  }

  // Match Pre-Wedding before Wedding so "Pre-Wedding" never falls into "Wedding"
  if (
    /pre[\s-]*wed|couple\s+shoot|post[\s-]*wed|save\s+the\s+date/.test(combined)
  ) {
    return { eventType: 'Pre-Wedding', otherEventType: '' };
  }

  if (/engagement|ring\s+ceremony|sagai|roka/.test(combined)) {
    return { eventType: 'Engagement', otherEventType: '' };
  }

  if (/maternity|newborn|new\s*born|baby|infant|toddler|kids|bump/.test(combined)) {
    return { eventType: 'Maternity & Newborn', otherEventType: '' };
  }

  if (
    /birthday|anniversary|family|naming|cradle|mundan|housewarm|thread\s+ceremony|baby\s+shower/.test(
      combined
    )
  ) {
    return { eventType: 'Birthday & Family', otherEventType: '' };
  }

  if (/corporate|conference|summit|seminar|business|annual\s+day|office/.test(combined)) {
    return { eventType: 'Corporate Event', otherEventType: '' };
  }

  if (
    /fashion|commercial|product|editorial|brand|portfolio|ad\s+shoot|catalog|e-?commerce/.test(
      combined
    )
  ) {
    return { eventType: 'Fashion / Commercial Shoot', otherEventType: '' };
  }

  if (
    /wedding|bridal|reception|sangeet|haldi|mehndi|mehendi|baraat|vivah|nikah|anand\s+karaj/.test(
      combined
    )
  ) {
    return { eventType: 'Wedding', otherEventType: '' };
  }

  if (/sport|tournament|marathon|cricket|match/.test(combined)) {
    return { eventType: 'Other', otherEventType: 'Sports Coverage' };
  }

  if (/live\s*stream|livestream|broadcast|webcast/.test(combined)) {
    return { eventType: 'Other', otherEventType: 'Live Streaming' };
  }

  const fallbackLabel = (categoryName || packageName || '').trim().slice(0, 80);
  if (fallbackLabel) {
    return { eventType: 'Other', otherEventType: fallbackLabel };
  }

  return { eventType: 'Wedding', otherEventType: '' };
}

export interface StorefrontTrustMetric {
  id: string;
  value: string;
  label: string;
}

export interface TrustMetricsInput {
  foundedYear?: number | null;
  serviceAreas?: string | null;
  packagesCount: number;
  gmbRating?: number | null;
  gmbReviewCount?: number | null;
  city?: string | null;
  state?: string | null;
  currentYear?: number;
}

/**
 * Derives truthful credibility metrics solely from real studio profile facts,
 * published packages, and verified GMB ratings. Returns [] when < 2 valid metrics
 * exist so no empty strip or placeholder claims are ever displayed.
 */
export function buildStorefrontTrustMetrics(
  input: TrustMetricsInput
): StorefrontTrustMetric[] {
  const metrics: StorefrontTrustMetric[] = [];
  const nowYear = input.currentYear ?? new Date().getFullYear();

  if (
    typeof input.foundedYear === 'number' &&
    Number.isInteger(input.foundedYear) &&
    input.foundedYear >= 1950 &&
    input.foundedYear <= nowYear
  ) {
    const years = nowYear - input.foundedYear;
    metrics.push({
      id: 'experience',
      value: years > 0 ? `${years}+ Years` : `Est. ${input.foundedYear}`,
      label: `Crafting Stories Since ${input.foundedYear}`,
    });
  }

  if (input.packagesCount > 0) {
    metrics.push({
      id: 'collections',
      value: `${input.packagesCount}`,
      label:
        input.packagesCount === 1
          ? 'Curated Package Collection'
          : 'Curated Package Collections',
    });
  }

  if (typeof input.gmbRating === 'number' && input.gmbRating > 0) {
    metrics.push({
      id: 'rating',
      value: `${input.gmbRating.toFixed(1)} ★`,
      label:
        input.gmbReviewCount && input.gmbReviewCount > 0
          ? `${input.gmbReviewCount} Verified Google Reviews`
          : 'Verified Google Rating',
    });
  }

  const coverageText =
    input.serviceAreas?.trim() ||
    [input.city?.trim(), input.state?.trim()].filter(Boolean).join(', ');

  if (coverageText) {
    metrics.push({
      id: 'areas',
      value: coverageText,
      label: 'Primary Coverage Regions',
    });
  }

  return metrics.length >= 2 ? metrics.slice(0, 4) : [];
}

export interface UnifiedStorefrontReview {
  id: string;
  authorName: string;
  authorPhotoUrl?: string;
  rating: number;
  text: string;
  subtitle: string;
  sourceLabel: 'Google Maps' | 'Verified Client';
}

export function mergeStorefrontReviews(
  gmbReviews?: GmbReview[] | null,
  customTestimonials?: StorefrontTestimonial[] | null
): UnifiedStorefrontReview[] {
  const result: UnifiedStorefrontReview[] = [];

  if (Array.isArray(gmbReviews)) {
    for (const rev of gmbReviews) {
      if (!rev?.authorName?.trim() || !rev?.text?.trim()) continue;
      result.push({
        id: rev.id || `gmb-${result.length}`,
        authorName: rev.authorName.trim(),
        authorPhotoUrl: rev.authorPhotoUrl ?? undefined,
        rating: Math.min(5, Math.max(1, Math.round(rev.rating || 5))),
        text: rev.text.trim(),
        subtitle: rev.relativeTime || 'Google Reviewer',
        sourceLabel: 'Google Maps',
      });
    }
  }

  if (Array.isArray(customTestimonials)) {
    for (const item of customTestimonials) {
      if (item?.published === false) continue;
      if (!item?.authorName?.trim() || !item?.text?.trim()) continue;
      result.push({
        id: item.id || `cust-${result.length}`,
        authorName: item.authorName.trim(),
        rating: Math.min(5, Math.max(1, Math.round(item.rating || 5))),
        text: item.text.trim(),
        subtitle:
          [item.eventType?.trim(), item.dateLabel?.trim()]
            .filter(Boolean)
            .join(' • ') || 'Verified Client',
        sourceLabel: 'Verified Client',
      });
    }
  }

  return result;
}

export interface ResolvedStorefrontFaq {
  id: string;
  question: string;
  answer: string;
}

/**
 * Resolves tenant-configured FAQs or studio-neutral defaults dynamically
 * interpolating the studio name without hardcoded prices, tax percentages,
 * or single-studio contact numbers.
 */
export function resolveStorefrontFaqs(
  customFaqs?: StorefrontFaqItem[] | null,
  studioName = 'Our Studio'
): ResolvedStorefrontFaq[] {
  const safeStudio = studioName.trim() || 'Our Studio';

  if (Array.isArray(customFaqs)) {
    const cleaned = customFaqs
      .filter((item) => item?.question?.trim() && item?.answer?.trim())
      .map((item, idx) => ({
        id: item.id?.trim() || `custom-faq-${idx}`,
        question: item.question.trim(),
        answer: item.answer.trim(),
      }));
    if (cleaned.length > 0) {
      return cleaned;
    }
  }

  return [
    {
      id: 'default-booking',
      question: `How far in advance should we book ${safeStudio}, and how is a date confirmed?`,
      answer: `Popular wedding and peak-season dates often reserve several months ahead. Submit an availability inquiry above with your tentative date and event details; once ${safeStudio} confirms availability and shares a formal quotation, your dates are locked upon receiving the agreed booking advance.`,
    },
    {
      id: 'default-delivery',
      question: 'What is the typical delivery timeline for photos, highlight reels, and full films?',
      answer: `Selected preview highlights are usually shared first through your online Client Portal, followed by color-graded galleries, edited films, and custom album layouts in staged milestones. Exact turnaround windows are clearly listed in your event quotation.`,
    },
    {
      id: 'default-travel',
      question: 'Do you travel outside your home city for destination shoots?',
      answer: `Yes, ${safeStudio} covers both local celebrations and outstation destination events. Outstation travel, accommodation, and logistics are transparently detailed inside your personalized quotation before you confirm.`,
    },
    {
      id: 'default-custom',
      question: 'Can we customize deliverables or combine functions into one package?',
      answer: `Absolutely. Every celebration is unique — you can select any collection above as a starting point and let our team know which ceremonies, candid/traditional crews, drone shots, or albums you want added or adjusted.`,
    },
    {
      id: 'default-raw-proofing',
      question: 'How do photo selection and final digital delivery work?',
      answer: `Confirmed clients receive private access to the ${safeStudio} Client Portal, where you can review curations, shortlist favorite images for album design, and track post-production milestones directly from your phone or laptop.`,
    },
    {
      id: 'default-reschedule',
      question: 'What happens if our event date needs to be rescheduled?',
      answer: `We understand plans can shift. Please notify ${safeStudio} as early as possible — rescheduling options depend on crew availability for your new date and follow the terms outlined in your approved booking agreement.`,
    },
  ];
}

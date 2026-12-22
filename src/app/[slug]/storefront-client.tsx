'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Camera,
  Heart,
  Calendar,
  Sparkles,
  Phone,
  Mail,
  MapPin,
  MessageSquare,
  ArrowRight,
  CheckCircle2,
  Star,
  ShieldCheck,
  Award,
  Clock,
  Film,
  Layers,
  ChevronRight,
  ExternalLink,
  Send,
  User,
  Check,
  Loader2,
  AlertCircle,
  Menu,
  X,
  Lock,
  Images,
} from 'lucide-react';
import { submitStorefrontInquiryAction } from '@/actions/storefront-inquiry.actions';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { formatMoney } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { GmbPhoto, GmbReview } from '@/services/marketing/gmb.service';
import { StorefrontGmbGallery } from '@/components/storefront/storefront-gmb-gallery';
import { StorefrontGmbReviews } from '@/components/storefront/storefront-gmb-reviews';
import { StorefrontFaq } from '@/components/storefront/storefront-faq';
import {
  buildStorefrontTrustMetrics,
  mapServiceToEventType,
  mergeStorefrontReviews,
  resolveStorefrontFaqs,
} from '@/lib/storefront/phase2-helpers';
import {
  resolveStorefrontConfig,
  type StorefrontConfig,
} from '@/lib/validations/storefront-config.schema';
import {
  STOREFRONT_THEME_CONFIG,
  STOREFRONT_ACCENT_CONFIG,
  getStorefrontThemeStyle,
} from '@/constants/storefront-themes.constants';
import {
  resolveCommitmentTenets,
  type CommitmentTenet,
} from '@/constants/commitment-tenets.constants';

export interface StorefrontPackageItem {
  id: string;
  name: string;
  quantity?: number;
}

export interface StorefrontPackage {
  id: string;
  name: string;
  categoryName?: string;
  basePrice: number;
  notes?: string | null;
  items: StorefrontPackageItem[];
}

export interface StorefrontPortfolioItem {
  id: string;
  title: string;
  category: 'Weddings' | 'Pre-Wedding' | 'Portraits' | 'Cinematic';
  imageUrl: string;
  tag?: string;
}

export interface StorefrontVideo {
  id: string;
  title: string;
  url: string;
  category: string;
}

export interface StorefrontData {
  tenant: {
    id: string;
    name: string;
    slug: string | null;
    bio: string | null;
    logoUrl: string | null;
    website: string | null;
    email: string | null;
    phone: string | null;
    city: string | null;
    state: string | null;
    address: string | null;
    currency: string;
    gmbPlaceId?: string | null;
    defaultPromoVideoUrl?: string | null;
  };
  packages: StorefrontPackage[];
  portfolioItems: StorefrontPortfolioItem[];
  videos?: StorefrontVideo[];
  gmb?: {
    placeId: string;
    rating?: number;
    userRatingCount?: number;
    writeReviewUri: string;
    reviews: GmbReview[];
    photos: GmbPhoto[];
  } | null;
  attributionSource?: string;
  storefrontConfig?: StorefrontConfig;
  commitmentTenets?: CommitmentTenet[];
}

interface StorefrontClientProps {
  data: StorefrontData;
}

/**
 * Extracts embeddable video URL for YouTube links.
 * Supports standard watch, youtu.be, embed, and shorts formats.
 */
function getYouTubeEmbedUrl(url: string): string | null {
  if (!url) return null;
  const regExp = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/;
  const match = url.match(regExp);
  return match && match[1]
    ? `https://www.youtube-nocookie.com/embed/${match[1]}?rel=0&modestbranding=1`
    : null;
}

/**
 * Extracts embeddable URL for Instagram Reels / Posts.
 */
function getInstagramEmbedUrl(url: string): string | null {
  if (!url) return null;
  const match = url.match(/instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]+)/);
  return match && match[1] ? `https://www.instagram.com/reel/${match[1]}/embed` : null;
}

export function StorefrontClient({ data }: StorefrontClientProps) {
  const { tenant, packages, gmb } = data;
  const portfolioList = data.portfolioItems || [];

  // Assemble featured videos (primary promo video + studio videos)
  const rawVideos = data.videos || [];
  const allVideos: StorefrontVideo[] = [...rawVideos];
  if (
    tenant.defaultPromoVideoUrl &&
    !allVideos.some((v) => v.url === tenant.defaultPromoVideoUrl)
  ) {
    allVideos.unshift({
      id: 'promo-hero-vid',
      title: 'Featured Studio Showcase',
      url: tenant.defaultPromoVideoUrl,
      category: 'Weddings',
    });
  }
  const validVideos = allVideos.filter((v) => Boolean(v.url && v.url.trim()));

  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [inquiryFirstName, setInquiryFirstName] = useState('');
  const [inquiryLastName, setInquiryLastName] = useState('');
  const [inquiryPhone, setInquiryPhone] = useState('');
  const [sameAsPhone, setSameAsPhone] = useState(true);
  const [inquiryWhatsapp, setInquiryWhatsapp] = useState('');
  const [inquiryEmail, setInquiryEmail] = useState('');
  const [inquiryEventType, setInquiryEventType] = useState('Wedding');
  const [inquiryOtherEventType, setInquiryOtherEventType] = useState('');
  const [inquiryDate, setInquiryDate] = useState('');
  const [inquiryBudgetRange, setInquiryBudgetRange] = useState('');
  const [inquiryPreferredTime, setInquiryPreferredTime] = useState('Anytime');
  const [inquiryNotes, setInquiryNotes] = useState('');
  const [selectedPackage, setSelectedPackage] = useState<string | null>(null);
  const [autoSelectedEventHint, setAutoSelectedEventHint] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inquiryError, setInquiryError] = useState<string | null>(null);
  const [otherEventTypeError, setOtherEventTypeError] = useState<string | null>(null);
  const [inquirySuccessMsg, setInquirySuccessMsg] = useState<string | null>(null);
  const [inquirySubmitted, setInquirySubmitted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isContactInView, setIsContactInView] = useState(false);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);

  const config = React.useMemo(
    () => resolveStorefrontConfig(data.storefrontConfig),
    [data.storefrontConfig]
  );
  const themeMeta =
    STOREFRONT_THEME_CONFIG[config.theme] || STOREFRONT_THEME_CONFIG.royal_dark;
  const accentMeta =
    STOREFRONT_ACCENT_CONFIG[config.accentColor] || STOREFRONT_ACCENT_CONFIG.amber;
  const themeStyle = React.useMemo(
    () => getStorefrontThemeStyle(config.theme, config.accentColor),
    [config.theme, config.accentColor]
  );
  const heroImages = config.heroImages || [];
  const tenetsList = React.useMemo(
    () =>
      data.commitmentTenets && data.commitmentTenets.length > 0
        ? data.commitmentTenets
        : resolveCommitmentTenets({}),
    [data.commitmentTenets]
  );

  const firstNameInputRef = useRef<HTMLInputElement | null>(null);
  const otherEventTypeInputRef = useRef<HTMLInputElement | null>(null);
  const contactSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (heroImages.length <= 1 || typeof window === 'undefined') return;
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const timer = window.setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % heroImages.length);
    }, 5500);

    return () => window.clearInterval(timer);
  }, [heroImages.length]);

  useEffect(() => {
    const target = contactSectionRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsContactInView(entry.isIntersecting);
      },
      { threshold: 0.08 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  const scrollToSection = (sectionId: string, focusFirstName = false) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
    if (focusFirstName) {
      window.setTimeout(() => {
        firstNameInputRef.current?.focus({ preventScroll: true });
      }, 450);
    }
  };

  const handleSelectServiceCard = (pkg: StorefrontPackage) => {
    const mapped = mapServiceToEventType(pkg.categoryName, pkg.name);
    setSelectedPackage(pkg.name);
    setInquiryEventType(mapped.eventType);
    setInquiryOtherEventType(mapped.otherEventType);
    setOtherEventTypeError(null);
    setAutoSelectedEventHint(
      mapped.eventType === 'Other' && mapped.otherEventType
        ? `Other (${mapped.otherEventType})`
        : mapped.eventType
    );
    scrollToSection('contact', true);
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInquiryPhone(val);
    if (sameAsPhone) {
      setInquiryWhatsapp(val);
    }
  };

  const handleSameAsPhoneToggle = (checked: boolean) => {
    setSameAsPhone(checked);
    if (checked) {
      setInquiryWhatsapp(inquiryPhone);
    }
  };

  const handleEventTypeChange = (nextType: string) => {
    setInquiryEventType(nextType);
    setOtherEventTypeError(null);
    if (nextType === 'Other') {
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          const input = otherEventTypeInputRef.current;
          if (input) {
            input.focus({ preventScroll: true });
            input.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 40);
      });
    } else {
      setInquiryOtherEventType('');
    }
  };

  // Clean phone for WhatsApp click-to-chat
  const cleanPhone = (tenant.phone || '').replace(/[^0-9]/g, '');
  const whatsAppUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
        `Hi ${tenant.name}, I came across your studio storefront and would like to inquire about booking availability.`
      )}`
    : null;

  // Filtered portfolio
  const filteredPortfolio =
    activeCategory === 'All'
      ? portfolioList
      : portfolioList.filter((item) => item.category === activeCategory);

  const categories = ['All', 'Weddings', 'Pre-Wedding', 'Portraits', 'Cinematic'];

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtherEventTypeError(null);
    if (!inquiryFirstName.trim()) {
      setInquiryError('Please provide your first name.');
      return;
    }
    if (!inquiryLastName.trim()) {
      setInquiryError('Please provide your last name.');
      return;
    }
    if (!inquiryPhone.trim() || inquiryPhone.trim().length < 6) {
      setInquiryError('Please provide a valid mobile number (at least 6 digits).');
      return;
    }
    const resolvedWhatsapp = sameAsPhone ? inquiryPhone.trim() : inquiryWhatsapp.trim();
    if (!resolvedWhatsapp || resolvedWhatsapp.length < 6) {
      setInquiryError('Please provide a valid WhatsApp number (at least 6 digits).');
      return;
    }
    if (!inquiryEventType.trim()) {
      setInquiryError('Please select an event type.');
      return;
    }
    if (inquiryEventType === 'Other' && !inquiryOtherEventType.trim()) {
      const msg = 'Please specify your custom event type.';
      setOtherEventTypeError(msg);
      setInquiryError(msg);
      window.requestAnimationFrame(() => {
        const input = otherEventTypeInputRef.current;
        if (input) {
          input.focus({ preventScroll: true });
          input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
      return;
    }
    if (!inquiryDate.trim()) {
      setInquiryError('Please select your tentative event date.');
      return;
    }
    if (!inquiryBudgetRange.trim()) {
      setInquiryError('Please enter your estimated budget (e.g., ₹85,000 or ₹1,00,000 - ₹1,20,000).');
      return;
    }
    if (!inquiryPreferredTime.trim()) {
      setInquiryError('Please select your preferred contact time.');
      return;
    }

    setIsSubmitting(true);
    setInquiryError(null);

    try {
      let resolvedSource = data.attributionSource || 'STOREFRONT';
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const urlSource = params.get('source') || params.get('utm_source');
        if (urlSource && urlSource.trim()) {
          resolvedSource = urlSource
            .trim()
            .toUpperCase()
            .replace(/[\s-]+/g, '_')
            .replace(/[^A-Z0-9_]/g, '') || resolvedSource;
        }
      }

      const res = await submitStorefrontInquiryAction({
        tenantId: tenant.id,
        tenantSlug: tenant.slug,
        source: resolvedSource,
        firstName: inquiryFirstName.trim(),
        lastName: inquiryLastName.trim(),
        phone: inquiryPhone.trim(),
        whatsapp: resolvedWhatsapp,
        email: inquiryEmail.trim() || null,
        eventType: inquiryEventType,
        otherEventType: inquiryEventType === 'Other' ? inquiryOtherEventType.trim() : undefined,
        eventDate: inquiryDate.trim(),
        budgetRange: inquiryBudgetRange.trim(),
        preferredContactTime: inquiryPreferredTime.trim(),
        notes: inquiryNotes.trim() || null,
        selectedPackageName: selectedPackage || null,
      });

      if (res.success) {
        setInquirySuccessMsg(res.message || 'Your inquiry has been received!');
        setInquirySubmitted(true);
      } else {
        setInquiryError(res.error || 'Failed to submit inquiry. Please try again.');
      }
    } catch (err: any) {
      setInquiryError(err?.message || 'A network error occurred. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const loginUrl = `/${tenant.slug || 'studio'}/login${tenant.slug ? `?studio=${encodeURIComponent(tenant.slug)}` : ''}`;
  const hasGmbPhotos = Boolean(gmb?.photos && gmb.photos.length > 0);
  const trustMetrics = React.useMemo(
    () =>
      buildStorefrontTrustMetrics({
        foundedYear: config.foundedYear,
        serviceAreas: config.serviceAreas,
        packagesCount: packages.length,
        gmbRating: gmb?.rating,
        gmbReviewCount: gmb?.userRatingCount,
        city: tenant.city,
        state: tenant.state,
      }),
    [
      config.foundedYear,
      config.serviceAreas,
      packages.length,
      gmb?.rating,
      gmb?.userRatingCount,
      tenant.city,
      tenant.state,
    ]
  );
  const hasAnyReviews = React.useMemo(
    () => mergeStorefrontReviews(gmb?.reviews, config.testimonials).length > 0,
    [gmb?.reviews, config.testimonials]
  );
  const hasFaqSection = React.useMemo(
    () =>
      config.showFaq !== false &&
      resolveStorefrontFaqs(config.faqs, tenant.name).length > 0,
    [config.showFaq, config.faqs, tenant.name]
  );
  const secondaryGalleryId =
    portfolioList.length > 0
      ? 'portfolio'
      : hasGmbPhotos
        ? 'google-gallery'
        : hasAnyReviews
          ? 'reviews'
          : 'contact';

  const navItems = [
    { id: 'about', label: 'About', show: true },
    { id: 'portfolio', label: 'Portfolio', show: portfolioList.length > 0 },
    { id: 'films', label: 'Films & Reels', show: validVideos.length > 0 },
    { id: 'google-gallery', label: 'Moments', show: hasGmbPhotos },
    { id: 'services', label: 'Services', show: packages.length > 0 },
    { id: 'reviews', label: 'Reviews', show: hasAnyReviews },
    { id: 'faq', label: 'FAQ', show: hasFaqSection },
    { id: 'contact', label: 'Contact', show: true },
  ].filter((item) => item.show);

  return (
    <div
      style={themeStyle}
      className={cn(
        'min-h-screen bg-background text-foreground selection:bg-primary/20 selection:text-primary pb-24 md:pb-0',
        themeMeta.isDark && 'dark'
      )}
    >
      {/* 1. Global Navigation Bar */}
      <nav className="sticky top-0 z-50 w-full border-b border-border/70 bg-background/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 md:h-20 flex items-center justify-between gap-3">
          {/* Studio Brand */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {tenant.logoUrl ? (
              <img
                src={tenant.logoUrl}
                alt={tenant.name}
                className="w-9 h-9 md:w-10 md:h-10 rounded-xl object-cover border border-border shadow-2xs shrink-0"
              />
            ) : (
              <div className="w-9 h-9 md:w-10 md:h-10 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold text-lg shadow-2xs shrink-0">
                <Camera className="w-4 h-4 md:w-5 md:h-5" />
              </div>
            )}
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold text-sm sm:text-base md:text-lg tracking-tight text-foreground truncate">
                {tenant.name}
              </span>
              <span className="text-[10px] md:text-[11px] font-semibold text-muted-foreground uppercase tracking-widest truncate">
                Photography &amp; Cinema
              </span>
            </div>
          </div>

          {/* Nav Links (Desktop) */}
          <div className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-medium text-muted-foreground">
            {navItems.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(item.id, item.id === 'contact');
                }}
                className="hover:text-foreground transition-colors whitespace-nowrap"
              >
                {item.label}
              </a>
            ))}
          </div>

          {/* Desktop Action CTAs */}
          <div className="hidden md:flex items-center gap-3 shrink-0">
            <Link
              href={loginUrl}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-full hover:bg-muted/70 transition-colors"
              title="Only for clients with an existing confirmed booking"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Existing Client? Portal</span>
            </Link>

            <button
              type="button"
              onClick={() => scrollToSection('contact', true)}
              className={cn(
                buttonVariants({ variant: 'default', size: 'sm' }),
                'inline-flex gap-2 text-xs font-semibold rounded-full px-5 shadow-xs cursor-pointer'
              )}
            >
              <span>Book Shoot</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Mobile Compact Book CTA + Hamburger Button */}
          <div className="flex md:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => scrollToSection('contact', true)}
              className={cn(
                buttonVariants({ variant: 'default', size: 'sm' }),
                'h-9 px-3.5 rounded-full text-xs font-bold gap-1.5 shadow-xs'
              )}
            >
              <span>Book</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-border bg-card text-foreground hover:bg-muted transition-colors"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-border/80 bg-background/98 backdrop-blur-lg shadow-xl animate-in fade-in-0 slide-in-from-top-2 duration-200">
            <div className="max-w-7xl mx-auto px-4 py-4 space-y-2">
              <div className="grid grid-cols-1 gap-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToSection(item.id, item.id === 'contact')}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold text-foreground hover:bg-muted transition-colors text-left"
                  >
                    <span>{item.label}</span>
                    <ChevronRight className="w-4 h-4 text-muted-foreground" />
                  </button>
                ))}
              </div>

              <div className="border-t border-border/70 my-3 pt-3">
                <p className="px-3.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Already Booked Your Shoot?
                </p>
                <Link
                  href={loginUrl}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-border/80 bg-muted/40 hover:bg-muted transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-background border border-border flex items-center justify-center shrink-0 text-muted-foreground">
                      <Lock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-foreground">Client Portal Login</div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        View photos, galleries &amp; invoices
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </nav>

      {/* 2. Hero Section with Cinematic Visuals / Cross-Fade Slider */}
      <header className="relative min-h-[82vh] md:min-h-[85vh] flex items-center justify-center overflow-hidden bg-slate-950 text-white">
        {/* Background Slides / Fallback Backdrop */}
        {heroImages.length > 0 ? (
          heroImages.map((slide, idx) => (
            <img
              key={`${slide.url}-${idx}`}
              src={slide.url}
              alt={slide.alt || `${tenant.name} showcase slide ${idx + 1}`}
              className={cn(
                'absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ease-out motion-reduce:transition-none',
                idx === activeSlideIndex ? 'opacity-65' : 'opacity-0 pointer-events-none'
              )}
            />
          ))
        ) : (
          <div
            className="absolute inset-0 bg-cover bg-center opacity-40 scale-105 transition-transform duration-1000 ease-out"
            style={{
              backgroundImage: `url('https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=2000&q=85')`,
            }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/45" />

        {/* Hero Content */}
        <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-6 py-16 md:py-20">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs font-medium text-white/95">
            <Sparkles className={cn('w-3.5 h-3.5', accentMeta.accentTextDarkBgClass)} />
            <span>
              {config.heroEyebrow.trim() || 'Award-Winning Wedding & Portrait Visuals'}
            </span>
          </div>

          <h1 className="text-3xl sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-[1.08] text-white">
            {config.heroTitle.trim() || `Capturing Timeless Moments With ${tenant.name}`}
          </h1>

          <p className="text-base sm:text-xl text-slate-200 max-w-2xl mx-auto font-light leading-relaxed">
            {config.heroSubtitle.trim() ||
              tenant.bio ||
              'Handcrafted wedding cinematography, candid imagery, and heirloom photo albums curated for modern couples.'}
          </p>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3.5 sm:gap-4">
            <button
              type="button"
              onClick={() => scrollToSection('contact', true)}
              className={cn(
                'w-full sm:w-auto inline-flex items-center justify-center gap-2.5 text-sm font-bold rounded-full px-8 py-4 shadow-xl transition-colors cursor-pointer',
                accentMeta.heroPrimaryBtnClass
              )}
            >
              <Calendar className="w-4 h-4" />
              <span>Book Your Shoot / Get a Quote</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => scrollToSection(secondaryGalleryId)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 text-sm font-semibold rounded-full px-8 py-4 bg-white/95 text-neutral-900 border border-neutral-300 shadow-sm hover:bg-neutral-100 transition-colors cursor-pointer"
            >
              <Images className="w-4 h-4 text-neutral-700" />
              <span>{portfolioList.length > 0 ? 'View Portfolio' : 'Moments on Google'}</span>
            </button>

            {validVideos.length > 0 && (
              <button
                type="button"
                onClick={() => scrollToSection('films')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 text-sm font-semibold rounded-full px-8 py-4 bg-slate-900/80 text-white border border-white/30 hover:bg-slate-800/90 backdrop-blur-md shadow-sm transition-colors cursor-pointer"
              >
                <Film className="w-4 h-4 text-purple-300" />
                <span>Watch Wedding Films</span>
              </button>
            )}
          </div>

          {heroImages.length > 1 && (
            <div className="pt-2 flex items-center justify-center gap-2" aria-label="Hero slider navigation">
              {heroImages.map((_, idx) => (
                <button
                  key={`hero-dot-${idx}`}
                  type="button"
                  onClick={() => setActiveSlideIndex(idx)}
                  aria-label={`Show slide ${idx + 1}`}
                  className={cn(
                    'h-2 rounded-full transition-all cursor-pointer',
                    idx === activeSlideIndex ? 'w-7 bg-white' : 'w-2 bg-white/40 hover:bg-white/70'
                  )}
                />
              ))}
            </div>
          )}

          {/* Truthful Studio Trust Metrics Strip (hidden cleanly when < 2 real metrics) */}
          {trustMetrics.length >= 2 && (
            <div
              aria-label="Studio Credibility Metrics"
              className="pt-10 grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 border-t border-white/15 max-w-4xl mx-auto text-left"
            >
              {trustMetrics.map((metric) => (
                <div
                  key={metric.id}
                  className="min-w-0 rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-3 backdrop-blur-xs"
                >
                  <div className="text-lg sm:text-2xl font-extrabold text-white break-words leading-tight">
                    {metric.value}
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-300 mt-1 leading-snug">
                    {metric.label}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* 3. About Studio Section */}
      <section id="about" className="py-24 border-b border-border/60 bg-card/30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
            {/* Left Narrative */}
            <div className="space-y-6">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                <Heart className="w-3.5 h-3.5" />
                <span>Our Philosophy & Craft</span>
              </div>

              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground leading-tight">
                Authentic, Unfiltered Emotion Preserved for Generations
              </h2>

              <p className="text-muted-foreground leading-relaxed text-sm sm:text-base">
                At <strong className="text-foreground">{tenant.name}</strong>, we believe photography is more
                than just sharp pictures. It is about bottle-capturing the nervous smile before the vows, the tearful
                embrace during the vidaai, and the boundless joy on the dance floor.
              </p>

              <div className="space-y-3 pt-2">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-bold text-sm text-foreground">Interactive Client Portal</h4>
                    <p className="text-xs text-muted-foreground">
                      Track your editing journey in real time, review photo selections, and access digital albums anywhere.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-bold text-sm text-foreground">Next-Day Raw Previews</h4>
                    <p className="text-xs text-muted-foreground">
                      Instant cloud backup and sneak-peek highlights shared within 24 hours of your ceremony.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-bold text-sm text-foreground">Archival Grade Print Lab</h4>
                    <p className="text-xs text-muted-foreground">
                      Museum-quality metallic paper and handmade flush-mount leather albums built to endure a lifetime.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Visual Feature Card */}
            <div className="relative">
              <div className="rounded-3xl overflow-hidden shadow-2xl border border-border/80">
                <img
                  src="https://images.unsplash.com/photo-1606800052052-a08af7148866?auto=format&fit=crop&w=1000&q=80"
                  alt="Wedding Couple"
                  className="w-full h-[450px] object-cover hover:scale-103 transition-transform duration-700"
                />
              </div>

              {/* Floating Studio Badge */}
              <div className="absolute -bottom-6 -left-6 bg-card border border-border p-5 rounded-2xl shadow-xl max-w-xs space-y-1.5 backdrop-blur-md hidden sm:block">
                <div className="inline-flex items-center gap-1.5 text-primary text-xs font-semibold">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Client-First Workflow</span>
                </div>
                <div className="font-bold text-sm text-foreground">Premier Studio Experience</div>
                <div className="text-xs text-muted-foreground">
                  Official client concierge, cloud storage, and white-glove album delivery.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3.5 Why Choose Us / Commitment & Craft Tenets */}
      {config.showWhyChooseUs && tenetsList.length > 0 && (
        <section id="why-choose-us" className="py-20 border-b border-border/60 bg-background">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center space-y-2.5 max-w-2xl mx-auto">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                <Award className="w-3.5 h-3.5" />
                <span>Our Craft &amp; Promise</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                Why Choose {tenant.name}
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Every celebration is documented with dedicated cinema craft, reliable cloud delivery, and heirloom care.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {tenetsList.map((tenet, idx) => (
                <Card
                  key={`storefront-tenet-${idx}`}
                  className="border-border/80 bg-card text-card-foreground rounded-2xl shadow-2xs hover:border-primary/40 transition-colors"
                >
                  <CardContent className="p-5 space-y-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-bold text-foreground leading-snug">
                        {tenet.title}
                      </h3>
                      {tenet.description && (
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {tenet.description}
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. Portfolio Grid Section (Rendered only when custom portfolio photos are configured) */}
      {portfolioList.length > 0 && (
        <section id="portfolio" className="py-24 border-b border-border/60">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            {/* Section Header */}
            <div className="text-center space-y-3 max-w-2xl mx-auto">
              <span className="text-xs font-bold uppercase tracking-wider text-primary">Curated Portfolio</span>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                Our Signature Showcase
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Explore our recent wedding ceremonies, pre-wedding destination shoots, and cinematic film stills.
              </p>

              {/* Category Filter Pills */}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-4">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className={cn(
                      'text-xs font-semibold px-4 py-2 rounded-full transition-all',
                      activeCategory === cat
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Masonry / Grid of Works */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredPortfolio.map((item) => (
                <div
                  key={item.id}
                  className="group relative rounded-2xl overflow-hidden border border-border/80 bg-card shadow-xs aspect-4/5 cursor-pointer"
                >
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-80 group-hover:opacity-90 transition-opacity" />

                  {/* Content Overlay */}
                  <div className="absolute bottom-0 left-0 right-0 p-6 space-y-1.5 text-white">
                    <Badge variant="secondary" className="bg-white/20 text-white text-[10px] uppercase font-bold border-none backdrop-blur-xs">
                      {item.category}
                    </Badge>
                    <h3 className="text-lg font-bold text-white group-hover:text-primary transition-colors">
                      {item.title}
                    </h3>
                    {item.tag && <p className="text-xs text-slate-300">{item.tag}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4.5 Featured Wedding Films & Reels Showcase */}
      {validVideos.length > 0 && (
        <section id="films" className="py-24 border-b border-border/60 bg-muted/20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            {/* Section Header */}
            <div className="text-center space-y-3 max-w-2xl mx-auto">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 text-xs font-semibold border border-purple-500/20">
                <Film className="w-3.5 h-3.5 text-purple-500" />
                <span>Cinematic Cinema &amp; Reels</span>
              </div>

              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                Featured Wedding Films &amp; Teasers
              </h2>

              <p className="text-sm text-muted-foreground leading-relaxed">
                Handcrafted wedding cinematography, audio vows, and emotional motion highlights preserved by{' '}
                <strong className="text-foreground">{tenant.name}</strong>.
              </p>
            </div>

            {/* Videos Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {validVideos.map((video, idx) => {
                const ytEmbed = getYouTubeEmbedUrl(video.url);
                const igEmbed = getInstagramEmbedUrl(video.url);

                return (
                  <div
                    key={video.id || `vid-${idx}`}
                    className="group rounded-2xl overflow-hidden border border-border/80 bg-card shadow-xs hover:shadow-lg transition-all duration-300 flex flex-col"
                  >
                    <div className="relative aspect-video w-full bg-black/90 overflow-hidden flex items-center justify-center">
                      {ytEmbed ? (
                        <iframe
                          src={ytEmbed}
                          title={video.title || `Featured Film ${idx + 1}`}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                          className="w-full h-full border-0"
                          loading="lazy"
                        />
                      ) : igEmbed ? (
                        <iframe
                          src={igEmbed}
                          title={video.title || `Instagram Reel ${idx + 1}`}
                          className="w-full h-full border-0"
                          allowFullScreen
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center p-6 text-center space-y-2">
                          <Film className="w-10 h-10 text-purple-400" />
                          <a
                            href={video.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-white bg-purple-600 hover:bg-purple-700 px-3 py-1.5 rounded-full font-semibold transition-colors"
                          >
                            <span>Watch Cinema Film</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>

                    <div className="p-4 space-y-1.5 flex-1 flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant="secondary"
                          className="text-[10px] uppercase font-bold tracking-wider bg-purple-500/10 text-purple-700 dark:text-purple-300 border-none"
                        >
                          {video.category || 'Cinema'}
                        </Badge>
                        <a
                          href={video.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-muted-foreground hover:text-foreground text-xs flex items-center gap-1 transition-colors"
                          title="Open video in new tab"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      <h3 className="text-sm font-bold text-foreground line-clamp-1 group-hover:text-primary transition-colors">
                        {video.title || 'Wedding Film Highlights'}
                      </h3>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 4.5 Google My Business Live Public Gallery (If available) */}
      <StorefrontGmbGallery
        placeId={tenant.gmbPlaceId}
        photos={gmb?.photos}
        studioName={tenant.name}
        isDarkTheme={themeMeta.isDark}
      />

      {/* 5. Services & Investment Packages (if available) */}
      {packages.length > 0 && (
        <section id="services" className="py-24 border-b border-border/60 bg-card/20 scroll-mt-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="text-center space-y-3 max-w-2xl mx-auto">
              <span className="text-xs font-bold uppercase tracking-wider text-primary">Transparent Investment</span>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                Signature Packages & Coverage
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Complete coverage tailored to intimate engagements, grand multi-day wedding celebrations, and destination events.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {packages.map((pkg, index) => {
                const isPopular = index === 1;
                return (
                  <Card
                    key={pkg.id}
                    className={cn(
                      'flex flex-col justify-between relative rounded-2xl border transition-all duration-300 shadow-xs',
                      isPopular
                        ? 'border-primary ring-2 ring-primary/20 shadow-xl bg-card'
                        : 'border-border/80 bg-card/70'
                    )}
                  >
                    {isPopular && (
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-[11px] font-bold uppercase tracking-wider px-3.5 py-1 rounded-full shadow-xs">
                        Most Requested
                      </div>
                    )}

                    <CardHeader className="pb-4">
                      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {pkg.categoryName || 'Wedding Collection'}
                      </div>
                      <CardTitle className="text-xl font-extrabold text-foreground">{pkg.name}</CardTitle>
                      <div className="pt-2">
                        <span className="text-3xl font-extrabold text-foreground">
                          {formatMoney(pkg.basePrice, tenant.currency)}
                        </span>
                        <span className="text-xs text-muted-foreground ml-1">/ event</span>
                      </div>
                      {pkg.notes && <CardDescription className="text-xs mt-2">{pkg.notes}</CardDescription>}
                    </CardHeader>

                    <CardContent className="space-y-3 pb-6 text-xs text-muted-foreground border-t border-border/60 pt-4">
                      {pkg.items && pkg.items.length > 0 ? (
                        pkg.items.map((item) => (
                          <div key={item.id} className="flex items-center gap-2">
                            <Check className="w-4 h-4 text-primary shrink-0" />
                            <span className="text-foreground">{item.name}</span>
                          </div>
                        ))
                      ) : (
                        <>
                          <div className="flex items-center gap-2">
                            <Check className="w-4 h-4 text-primary shrink-0" />
                            <span className="text-foreground">Full Day Photography & Cinema Coverage</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className="w-4 h-4 text-primary shrink-0" />
                            <span className="text-foreground">Client Portal Gallery Proofing</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className="w-4 h-4 text-primary shrink-0" />
                            <span className="text-foreground">Handcrafted Leather Album Included</span>
                          </div>
                        </>
                      )}
                    </CardContent>

                    <CardFooter className="pt-2">
                      <button
                        type="button"
                        onClick={() => handleSelectServiceCard(pkg)}
                        className={cn(
                          buttonVariants({
                            variant: isPopular ? 'default' : 'outline',
                          }),
                          'w-full font-semibold text-xs gap-2 cursor-pointer'
                        )}
                      >
                        <span>Book This Service</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 5.5 Verified Reviews Carousel (GMB + Studio Published Testimonials; hidden when 0 reviews) */}
      <StorefrontGmbReviews
        placeId={tenant.gmbPlaceId}
        reviews={gmb?.reviews}
        customTestimonials={config.testimonials}
        rating={gmb?.rating}
        userRatingCount={gmb?.userRatingCount}
        studioName={tenant.name}
        isDarkTheme={themeMeta.isDark}
      />

      {/* 5.75 Accessible FAQ Accordion */}
      <StorefrontFaq
        studioName={tenant.name}
        customFaqs={config.faqs}
        show={config.showFaq !== false}
      />

      {/* 6. Contact & Inquiry Section */}
      <section ref={contactSectionRef} id="contact" className="py-24 scroll-mt-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
            {/* Left Contact Info */}
            <div className="space-y-6">
              <span className="text-xs font-bold uppercase tracking-wider text-primary">Get In Touch</span>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                Let’s Create Something Extraordinary Together
              </h2>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Dates book out up to 12 months in advance. Share your wedding or shoot details with us, and our
                concierge team will get back to you with custom collections and availability.
              </p>

              <div className="space-y-4 pt-4 text-sm">
                {tenant.phone && (
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Phone className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Phone & Inquiries</div>
                      <a href={`tel:${tenant.phone}`} className="font-semibold text-foreground hover:underline">
                        {tenant.phone}
                      </a>
                    </div>
                  </div>
                )}

                {tenant.email && (
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Direct Email</div>
                      <a href={`mailto:${tenant.email}`} className="font-semibold text-foreground hover:underline">
                        {tenant.email}
                      </a>
                    </div>
                  </div>
                )}

                {(tenant.city || tenant.address) && (
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Studio Location</div>
                      <span className="font-medium text-foreground">
                        {[tenant.address, tenant.city, tenant.state].filter(Boolean).join(', ')}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Direct WhatsApp CTA */}
              {whatsAppUrl && (
                <div className="pt-4">
                  <a
                    href={whatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      buttonVariants({ variant: 'default' }),
                      'bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-2 shadow-md'
                    )}
                  >
                    <MessageSquare className="w-4 h-4" />
                    Chat Directly on WhatsApp
                  </a>
                </div>
              )}
            </div>

            {/* Right Interactive Inquiry Form */}
            <Card className="border-border/80 shadow-md">
              <CardHeader>
                <CardTitle className="text-xl font-bold">Request Availability & Quote</CardTitle>
                <CardDescription className="text-xs">
                  Fill in your event details and our lead director will respond within 24 hours.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {inquirySubmitted ? (
                  <div className="p-6 text-center space-y-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                    <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                    <h4 className="font-bold text-base text-foreground">Inquiry Received!</h4>
                    <p className="text-xs text-muted-foreground">
                      {inquirySuccessMsg || `Thank you for reaching out to ${tenant.name}. Our studio team has received your details and will contact you shortly via WhatsApp or Phone.`}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setInquirySubmitted(false);
                        setInquiryFirstName('');
                        setInquiryLastName('');
                        setInquiryPhone('');
                        setSameAsPhone(true);
                        setInquiryWhatsapp('');
                        setInquiryEmail('');
                        setInquiryEventType('Wedding');
                        setInquiryOtherEventType('');
                        setInquiryDate('');
                        setInquiryBudgetRange('');
                        setInquiryPreferredTime('Anytime');
                        setInquiryNotes('');
                        setSelectedPackage(null);
                        setAutoSelectedEventHint(null);
                        setInquiryError(null);
                        setOtherEventTypeError(null);
                      }}
                      className="text-xs mt-2"
                    >
                      Send Another Inquiry
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleInquirySubmit} className="space-y-4 text-xs">
                    {inquiryError && (
                      <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg text-rose-600 dark:text-rose-400 flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span className="text-xs leading-relaxed">{inquiryError}</span>
                      </div>
                    )}

                    {(selectedPackage || autoSelectedEventHint) && (
                      <div className="flex items-center justify-between gap-2 p-2.5 bg-primary/10 border border-primary/20 rounded-lg">
                        <div className="flex items-center gap-2 min-w-0">
                          <Sparkles className="w-4 h-4 text-primary shrink-0" />
                          <span className="text-xs font-semibold text-foreground truncate">
                            {selectedPackage ? (
                              <>
                                Selected: <strong className="text-primary">{selectedPackage}</strong>
                              </>
                            ) : null}
                            {selectedPackage && autoSelectedEventHint ? ' • ' : ''}
                            {autoSelectedEventHint ? (
                              <span>Event Type: {autoSelectedEventHint}</span>
                            ) : null}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPackage(null);
                            setAutoSelectedEventHint(null);
                          }}
                          className="text-[11px] text-muted-foreground hover:text-foreground font-medium underline shrink-0"
                        >
                          Clear
                        </button>
                      </div>
                    )}

                    {/* Name: First & Last */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="inquiry-first-name" className="font-medium text-foreground block mb-1">
                          First Name *
                        </label>
                        <input
                          ref={firstNameInputRef}
                          id="inquiry-first-name"
                          type="text"
                          required
                          placeholder="e.g. Ananya"
                          value={inquiryFirstName}
                          onChange={(e) => setInquiryFirstName(e.target.value)}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                          disabled={isSubmitting}
                        />
                      </div>
                      <div>
                        <label className="font-medium text-foreground block mb-1">Last Name *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Sharma"
                          value={inquiryLastName}
                          onChange={(e) => setInquiryLastName(e.target.value)}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                          disabled={isSubmitting}
                        />
                      </div>
                    </div>

                    {/* Phone & WhatsApp */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-medium text-foreground block mb-1">Mobile Number *</label>
                        <input
                          type="tel"
                          required
                          placeholder="+91 98765 43210"
                          value={inquiryPhone}
                          onChange={handlePhoneChange}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                          disabled={isSubmitting}
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-medium text-foreground block">WhatsApp Number *</label>
                          <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={sameAsPhone}
                              onChange={(e) => handleSameAsPhoneToggle(e.target.checked)}
                              className="rounded border-border text-primary focus:ring-primary h-3.5 w-3.5"
                              disabled={isSubmitting}
                            />
                            <span>Same as Phone</span>
                          </label>
                        </div>
                        <input
                          type="tel"
                          required={!sameAsPhone}
                          placeholder="+91 98765 43210"
                          value={sameAsPhone ? inquiryPhone : inquiryWhatsapp}
                          onChange={(e) => setInquiryWhatsapp(e.target.value)}
                          disabled={sameAsPhone || isSubmitting}
                          className={cn(
                            "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary",
                            sameAsPhone && "opacity-75 bg-muted/50 cursor-not-allowed"
                          )}
                        />
                      </div>
                    </div>

                    {/* Email (Optional) */}
                    <div>
                      <label className="font-medium text-foreground block mb-1">
                        Email Address <span className="text-muted-foreground font-normal">(Optional)</span>
                      </label>
                      <input
                        type="email"
                        placeholder="name@example.com"
                        value={inquiryEmail}
                        onChange={(e) => setInquiryEmail(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                        disabled={isSubmitting}
                      />
                    </div>

                    {/* Event Type, Conditional Other, Date, Budget & Preferred Time */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div
                        className={cn(
                          inquiryEventType === 'Other' &&
                            'sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-amber-300/80 bg-amber-50/60 dark:bg-amber-950/25 dark:border-amber-700/60 p-3 transition-all'
                        )}
                      >
                        <div>
                          <label htmlFor="inquiry-event-type" className="font-medium text-foreground block mb-1">
                            Event Type *
                          </label>
                          <select
                            id="inquiry-event-type"
                            required
                            value={inquiryEventType}
                            onChange={(e) => handleEventTypeChange(e.target.value)}
                            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                            disabled={isSubmitting}
                          >
                            <option value="Wedding">Wedding</option>
                            <option value="Pre-Wedding">Pre-Wedding</option>
                            <option value="Engagement">Engagement</option>
                            <option value="Maternity & Newborn">Maternity & Newborn</option>
                            <option value="Birthday & Family">Birthday & Family</option>
                            <option value="Corporate Event">Corporate Event</option>
                            <option value="Fashion / Commercial Shoot">Fashion / Commercial Shoot</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>

                        {inquiryEventType === 'Other' && (
                          <div>
                            <label htmlFor="inquiry-other-event-type" className="font-medium text-foreground block mb-1">
                              Specify Your Event Type *
                            </label>
                            <input
                              ref={otherEventTypeInputRef}
                              id="inquiry-other-event-type"
                              type="text"
                              required
                              placeholder="e.g., Baby Shower, Naming Ceremony, Housewarming"
                              value={inquiryOtherEventType}
                              onChange={(e) => {
                                setInquiryOtherEventType(e.target.value);
                                if (otherEventTypeError && e.target.value.trim()) {
                                  setOtherEventTypeError(null);
                                }
                              }}
                              aria-invalid={Boolean(otherEventTypeError)}
                              className={cn(
                                'w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2',
                                otherEventTypeError
                                  ? 'border-rose-500 focus:ring-rose-500'
                                  : 'border-amber-400/80 focus:ring-amber-500'
                              )}
                              disabled={isSubmitting}
                            />
                            {otherEventTypeError && (
                              <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                                {otherEventTypeError}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      <div>
                        <label htmlFor="inquiry-event-date" className="font-medium text-foreground block mb-1">
                          Tentative Event Date *
                        </label>
                        <input
                          id="inquiry-event-date"
                          type="date"
                          required
                          min={new Date().toISOString().split('T')[0]}
                          value={inquiryDate}
                          onChange={(e) => setInquiryDate(e.target.value)}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                          disabled={isSubmitting}
                        />
                      </div>

                      <div>
                        <label htmlFor="inquiry-budget" className="font-medium text-foreground block mb-1">
                          Estimated Budget (₹) *
                        </label>
                        <input
                          id="inquiry-budget"
                          type="text"
                          required
                          placeholder="e.g., ₹85,000 or ₹1,00,000 - ₹1,20,000"
                          value={inquiryBudgetRange}
                          onChange={(e) => setInquiryBudgetRange(e.target.value)}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                          disabled={isSubmitting}
                        />
                      </div>

                      <div className={cn(inquiryEventType === 'Other' && 'sm:col-span-2')}>
                        <label htmlFor="inquiry-preferred-time" className="font-medium text-foreground block mb-1">
                          Preferred Contact Time *
                        </label>
                        <select
                          id="inquiry-preferred-time"
                          required
                          value={inquiryPreferredTime}
                          onChange={(e) => setInquiryPreferredTime(e.target.value)}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                          disabled={isSubmitting}
                        >
                          <option value="Anytime">Anytime</option>
                          <option value="Morning (10 AM - 1 PM)">Morning (10 AM - 1 PM)</option>
                          <option value="Afternoon (1 PM - 5 PM)">Afternoon (1 PM - 5 PM)</option>
                          <option value="Evening (5 PM - 8 PM)">Evening (5 PM - 8 PM)</option>
                        </select>
                      </div>
                    </div>

                    {/* Notes & Vision (Optional) */}
                    <div>
                      <label className="font-medium text-foreground block mb-1">
                        Requirements & Special Requests (Notes) <span className="text-muted-foreground font-normal">(Optional)</span>
                      </label>
                      <textarea
                        rows={3}
                        placeholder="Tell us about your venues, function count, coverage expectations, or visual themes..."
                        value={inquiryNotes}
                        onChange={(e) => setInquiryNotes(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary resize-none"
                        disabled={isSubmitting}
                      />
                    </div>

                    <Button type="submit" disabled={isSubmitting} className="w-full font-bold gap-2">
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Submitting Booking Inquiry...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>Submit Booking Inquiry</span>
                        </>
                      )}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* 6.5 Existing Booked Client Subtle Callout */}
      <section aria-label="Existing Client Portal" className="border-t border-border/60 bg-muted/30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-background border border-border flex items-center justify-center shrink-0 text-muted-foreground">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">
                Already a Booked Client?
              </p>
              <p className="text-xs text-muted-foreground">
                Access your galleries, selections &amp; payment status anytime.
              </p>
            </div>
          </div>

          <Link
            href={loginUrl}
            className="inline-flex items-center gap-2 text-xs font-semibold px-4 py-2 rounded-full border border-border bg-background text-foreground hover:bg-muted transition-colors shadow-2xs shrink-0"
          >
            <Lock className="w-3.5 h-3.5 text-muted-foreground" />
            <span>Client Portal</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* 7. Footer */}
      <footer className="border-t border-border/80 bg-card py-12 text-xs text-muted-foreground">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-bold text-foreground">{tenant.name}</span>
            <span>•</span>
            <span>© {new Date().getFullYear()} All rights reserved.</span>
          </div>

          <div className="flex items-center gap-6">
            <Link href={loginUrl} className="hover:text-foreground font-semibold flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-muted-foreground" />
              Client Portal Login
            </Link>
            <span>•</span>
            <span>Powered by FRAMIQ</span>
          </div>
        </div>
      </footer>

      {/* 8. Mobile Sticky Bottom Action Bar (auto-hides when #contact is in view) */}
      <div
        aria-hidden={isContactInView || mobileMenuOpen}
        className={cn(
          'fixed bottom-0 inset-x-0 z-40 md:hidden border-t border-border/80 bg-background/95 backdrop-blur-lg px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.12)] transition-all duration-300',
          isContactInView || mobileMenuOpen
            ? 'translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        )}
      >
        <div className="max-w-lg mx-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => scrollToSection('contact', true)}
            className={cn(
              'flex-1 h-11 rounded-full font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-transform',
              accentMeta.heroPrimaryBtnClass
            )}
          >
            <Calendar className="w-4 h-4 shrink-0" />
            <span>Book / Get Quote</span>
          </button>

          {whatsAppUrl ? (
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-11 px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-md shrink-0 active:scale-[0.98] transition-transform"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>WhatsApp</span>
            </a>
          ) : tenant.phone ? (
            <a
              href={`tel:${tenant.phone}`}
              className="h-11 px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-md shrink-0 active:scale-[0.98] transition-transform"
            >
              <Phone className="w-4 h-4 shrink-0" />
              <span>Call Studio</span>
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}

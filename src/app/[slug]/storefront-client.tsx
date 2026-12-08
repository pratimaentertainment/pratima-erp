'use client';

import React, { useState } from 'react';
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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inquiryError, setInquiryError] = useState<string | null>(null);
  const [inquirySuccessMsg, setInquirySuccessMsg] = useState<string | null>(null);
  const [inquirySubmitted, setInquirySubmitted] = useState(false);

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
      setInquiryError('Please specify your custom event type.');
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

  const loginUrl = `/${tenant.slug || 'studio'}/login`;

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-primary/20 selection:text-primary">
      {/* 1. Global Navigation Bar */}
      <nav className="sticky top-0 z-50 w-full border-b border-border/70 bg-background/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
          {/* Studio Brand */}
          <div className="flex items-center gap-3">
            {tenant.logoUrl ? (
              <img
                src={tenant.logoUrl}
                alt={tenant.name}
                className="w-10 h-10 rounded-xl object-cover border border-border shadow-2xs"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold text-lg shadow-2xs">
                <Camera className="w-5 h-5" />
              </div>
            )}
            <div className="flex flex-col">
              <span className="font-extrabold text-base sm:text-lg tracking-tight text-foreground line-clamp-1">
                {tenant.name}
              </span>
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">
                Photography & Cinema
              </span>
            </div>
          </div>

          {/* Nav Links (Desktop) */}
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
            <a href="#about" className="hover:text-foreground transition-colors">
              About
            </a>
            {portfolioList.length > 0 && (
              <a href="#portfolio" className="hover:text-foreground transition-colors">
                Portfolio
              </a>
            )}
            {validVideos.length > 0 && (
              <a href="#films" className="hover:text-foreground transition-colors">
                Films &amp; Reels
              </a>
            )}
            <a href="#google-gallery" className="hover:text-foreground transition-colors">
              Moments
            </a>
            {packages.length > 0 && (
              <a href="#services" className="hover:text-foreground transition-colors">
                Services & Investment
              </a>
            )}
            <a href="#reviews" className="hover:text-foreground transition-colors">
              Reviews
            </a>
            <a href="#contact" className="hover:text-foreground transition-colors">
              Contact
            </a>
          </div>

          {/* Action CTAs: Client Portal Login & Inquiry */}
          <div className="flex items-center gap-3">
            <Link
              href={loginUrl}
              className={cn(
                buttonVariants({ variant: 'outline', size: 'sm' }),
                'gap-2 text-xs font-semibold rounded-full px-4 border-primary/40 hover:bg-primary/5 hover:text-primary shadow-2xs'
              )}
            >
              <User className="w-3.5 h-3.5 text-primary" />
              <span>Client Portal</span>
            </Link>

            <a
              href="#contact"
              className={cn(
                buttonVariants({ variant: 'default', size: 'sm' }),
                'hidden sm:inline-flex gap-2 text-xs font-semibold rounded-full px-5 shadow-xs'
              )}
            >
              <span>Book Shoot</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </nav>

      {/* 2. Hero Section with Cinematic Visuals */}
      <header className="relative min-h-[85vh] flex items-center justify-center overflow-hidden bg-slate-950 text-white">
        {/* Background Overlay */}
        <div
          className="absolute inset-0 bg-cover bg-center opacity-40 scale-105 transition-transform duration-1000 ease-out"
          style={{
            backgroundImage: `url('https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=2000&q=85')`,
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/40" />

        {/* Hero Content */}
        <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-6 py-20">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs font-medium text-white/90">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Award-Winning Wedding & Portrait Visuals</span>
          </div>

          <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-[1.08] text-white">
            Capturing Timeless Moments With {tenant.name}
          </h1>

          <p className="text-base sm:text-xl text-slate-300 max-w-2xl mx-auto font-light leading-relaxed">
            {tenant.bio ||
              'Handcrafted wedding cinematography, candid imagery, and heirloom photo albums curated for modern couples.'}
          </p>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href={loginUrl}
              className={cn(
                buttonVariants({ variant: 'default', size: 'lg' }),
                'w-full sm:w-auto text-sm font-bold rounded-full px-8 py-6 shadow-xl bg-white text-slate-950 hover:bg-slate-100 gap-2.5'
              )}
            >
              <User className="w-4 h-4 text-primary" />
              <span>Access Client Portal</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            {validVideos.length > 0 && (
              <a
                href="#films"
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'lg' }),
                  'w-full sm:w-auto text-sm font-semibold rounded-full px-8 py-6 border-white/30 text-white hover:bg-white/10 backdrop-blur-sm gap-2'
                )}
              >
                <Film className="w-4 h-4 text-purple-400" />
                <span>Watch Wedding Films</span>
              </a>
            )}

            <a
              href={portfolioList.length > 0 ? '#portfolio' : '#google-gallery'}
              className={cn(
                buttonVariants({ variant: 'outline', size: 'lg' }),
                'w-full sm:w-auto text-sm font-semibold rounded-full px-8 py-6 border-white/30 text-white hover:bg-white/10 backdrop-blur-sm'
              )}
            >
              <span>{portfolioList.length > 0 ? 'View Portfolio' : 'Moments on Google'}</span>
            </a>
          </div>

          {/* Quick Metrics Banner */}
          <div className="pt-12 grid grid-cols-2 md:grid-cols-4 gap-6 border-t border-white/15 max-w-3xl mx-auto text-left">
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white">500+</div>
              <div className="text-xs text-slate-400 mt-0.5">Weddings Documented</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white">100%</div>
              <div className="text-xs text-slate-400 mt-0.5">Digital Gallery Proofing</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white">Archival</div>
              <div className="text-xs text-slate-400 mt-0.5">Handcrafted Leather Albums</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white">
                {gmb?.rating ? `${gmb.rating.toFixed(1)} ★` : '5.0 ★'}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {gmb?.userRatingCount
                  ? `${gmb.userRatingCount} Verified Google Reviews`
                  : 'Verified Client Reviews'}
              </div>
            </div>
          </div>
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
              <div className="absolute -bottom-6 -left-6 bg-card border border-border p-5 rounded-2xl shadow-xl max-w-xs space-y-1 backdrop-blur-md hidden sm:block">
                <div className="flex items-center gap-1.5 text-amber-500 text-sm">
                  {'★'.repeat(5)}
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
      />

      {/* 5. Services & Investment Packages (if available) */}
      {packages.length > 0 && (
        <section id="services" className="py-24 border-b border-border/60 bg-card/20">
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
                      <a
                        href="#contact"
                        onClick={() => setSelectedPackage(pkg.name)}
                        className={cn(
                          buttonVariants({
                            variant: isPopular ? 'default' : 'outline',
                          }),
                          'w-full font-semibold text-xs gap-2'
                        )}
                      >
                        <span>Select Collection</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </a>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 5.5 Google My Business Verified Reviews & Testimonials (If available) */}
      <StorefrontGmbReviews
        placeId={tenant.gmbPlaceId}
        reviews={gmb?.reviews}
        rating={gmb?.rating}
        userRatingCount={gmb?.userRatingCount}
        studioName={tenant.name}
      />

      {/* 6. Contact & Inquiry Section */}
      <section id="contact" className="py-24">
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
                        setInquiryError(null);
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

                    {selectedPackage && (
                      <div className="flex items-center justify-between p-2.5 bg-primary/10 border border-primary/20 rounded-lg">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-primary" />
                          <span className="text-xs font-semibold text-foreground">
                            Selected Collection: <strong className="text-primary">{selectedPackage}</strong>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedPackage(null)}
                          className="text-[11px] text-muted-foreground hover:text-foreground font-medium underline"
                        >
                          Clear
                        </button>
                      </div>
                    )}

                    {/* Name: First & Last */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-medium text-foreground block mb-1">First Name *</label>
                        <input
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

                    {/* Event Type & Date */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-medium text-foreground block mb-1">Event Type *</label>
                        <select
                          required
                          value={inquiryEventType}
                          onChange={(e) => setInquiryEventType(e.target.value)}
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
                      <div>
                        <label className="font-medium text-foreground block mb-1">Tentative Event Date *</label>
                        <input
                          type="date"
                          required
                          min={new Date().toISOString().split('T')[0]}
                          value={inquiryDate}
                          onChange={(e) => setInquiryDate(e.target.value)}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                          disabled={isSubmitting}
                        />
                      </div>
                    </div>

                    {/* Other Custom Event Type */}
                    {inquiryEventType === 'Other' && (
                      <div>
                        <label className="font-medium text-foreground block mb-1">Specify Event Type *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Silver Jubilee Celebration"
                          value={inquiryOtherEventType}
                          onChange={(e) => setInquiryOtherEventType(e.target.value)}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                          disabled={isSubmitting}
                        />
                      </div>
                    )}

                    {/* Estimated Budget (Custom Text) & Preferred Time */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-medium text-foreground block mb-1">Estimated Budget (₹) *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g., ₹85,000 or ₹1,00,000 - ₹1,20,000"
                          value={inquiryBudgetRange}
                          onChange={(e) => setInquiryBudgetRange(e.target.value)}
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
                          disabled={isSubmitting}
                        />
                      </div>
                      <div>
                        <label className="font-medium text-foreground block mb-1">Preferred Contact Time *</label>
                        <select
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

      {/* 7. Footer */}
      <footer className="border-t border-border/80 bg-card py-12 text-xs text-muted-foreground">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-bold text-foreground">{tenant.name}</span>
            <span>•</span>
            <span>© {new Date().getFullYear()} All rights reserved.</span>
          </div>

          <div className="flex items-center gap-6">
            <Link href={loginUrl} className="hover:text-foreground font-semibold flex items-center gap-1">
              <User className="w-3.5 h-3.5 text-primary" />
              Client Portal Login
            </Link>
            <span>•</span>
            <span>Powered by FRAMIQ</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

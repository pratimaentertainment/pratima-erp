'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Star,
  MessageSquarePlus,
  CheckCircle2,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { GmbReview } from '@/services/marketing/gmb.service';
import type { StorefrontTestimonial } from '@/lib/validations/storefront-config.schema';
import { mergeStorefrontReviews } from '@/lib/storefront/phase2-helpers';
import { cn } from '@/lib/utils';

export interface StorefrontGmbReviewsProps {
  placeId?: string | null;
  reviews?: GmbReview[];
  customTestimonials?: StorefrontTestimonial[];
  rating?: number;
  userRatingCount?: number;
  studioName?: string;
  isDarkTheme?: boolean;
  className?: string;
}

export function StorefrontGmbReviews({
  placeId,
  reviews,
  customTestimonials,
  rating,
  userRatingCount,
  studioName = 'Studio',
  isDarkTheme = false,
  className,
}: StorefrontGmbReviewsProps) {
  const mergedReviews = useMemo(
    () => mergeStorefrontReviews(reviews, customTestimonials),
    [reviews, customTestimonials]
  );

  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  // Strict multi-tenant empty-state guard: never show fake ratings or empty placeholders
  if (mergedReviews.length === 0) {
    return null;
  }

  const isUrl = placeId?.startsWith('http://') || placeId?.startsWith('https://');
  const writeReviewUrl = placeId
    ? isUrl
      ? placeId
      : `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`
    : null;

  const hasVerifiedRating = typeof rating === 'number' && rating > 0;

  const scrollToSlide = (targetIndex: number) => {
    const bounded = Math.max(0, Math.min(mergedReviews.length - 1, targetIndex));
    setActiveIndex(bounded);
    const track = trackRef.current;
    if (!track) return;
    const card = track.children.item(bounded) as HTMLElement | null;
    if (!card) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({
      left: card.offsetLeft,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  const handleTrackScroll = () => {
    const track = trackRef.current;
    if (!track || mergedReviews.length <= 1) return;
    const children = Array.from(track.children) as HTMLElement[];
    if (children.length === 0) return;

    let closestIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < children.length; i += 1) {
      const diff = Math.abs(children[i].offsetLeft - track.scrollLeft);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }
    if (closestIdx !== activeIndex) {
      setActiveIndex(closestIdx);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (mergedReviews.length <= 1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      scrollToSlide((activeIndex + 1) % mergedReviews.length);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      scrollToSlide((activeIndex - 1 + mergedReviews.length) % mergedReviews.length);
    }
  };

  return (
    <section
      id="reviews"
      className={cn(
        'py-20 sm:py-24 border-b border-border/60 bg-card/40 relative overflow-hidden scroll-mt-20',
        className
      )}
      aria-label="Client Testimonials & Reviews"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-2">
          <div className="space-y-3 max-w-2xl">
            <div
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold',
                isDarkTheme
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-400/25'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
              )}
            >
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              <span>Verified Client Reviews</span>
            </div>

            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
              Loved by Couples &amp; Families
            </h2>

            <p className="text-sm text-muted-foreground leading-relaxed">
              Real experiences shared by couples and clients for{' '}
              <strong className="text-foreground">{studioName}</strong>.
            </p>

            {hasVerifiedRating && (
              <div className="flex items-center gap-3 pt-1">
                <div className="flex items-center gap-1 text-amber-500">
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={i}
                      className={cn(
                        'w-4 h-4',
                        i < Math.round(rating) ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground/40'
                      )}
                    />
                  ))}
                </div>
                <span className="text-sm font-bold text-foreground">
                  {rating.toFixed(1)} / 5.0
                </span>
                {typeof userRatingCount === 'number' && userRatingCount > 0 && (
                  <span className="text-xs text-muted-foreground">
                    ({userRatingCount} Google Reviews)
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            {mergedReviews.length > 1 && (
              <div className="hidden md:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => scrollToSlide(activeIndex - 1)}
                  disabled={activeIndex === 0}
                  aria-label="Previous review"
                  className="w-10 h-10 rounded-full border border-border bg-card text-foreground flex items-center justify-center hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSlide(activeIndex + 1)}
                  disabled={activeIndex >= mergedReviews.length - 1}
                  aria-label="Next review"
                  className="w-10 h-10 rounded-full border border-border bg-card text-foreground flex items-center justify-center hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {writeReviewUrl && (
              <a
                href={writeReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: 'default', size: 'lg' }),
                  'bg-blue-600 hover:bg-blue-700 text-white font-semibold gap-2 rounded-full px-6 shadow-md transition-all duration-200'
                )}
              >
                <MessageSquarePlus className="w-4 h-4" />
                <span>Write a Review on Google</span>
                <ExternalLink className="w-3.5 h-3.5 ml-0.5 opacity-80" />
              </a>
            )}
          </div>
        </div>

        {/* Accessible Scroll-Snap Carousel */}
        <div
          role="region"
          aria-roledescription="carousel"
          aria-label="Client testimonials carousel"
          tabIndex={0}
          onKeyDown={handleKeyDown}
          className="focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-2xl"
        >
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            className="flex gap-4 sm:gap-6 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {mergedReviews.map((rev, idx) => (
              <Card
                key={rev.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`Review ${idx + 1} of ${mergedReviews.length}`}
                className="shrink-0 w-[86%] sm:w-[calc(50%-0.75rem)] lg:w-[calc(33.333%-1rem)] snap-start flex flex-col justify-between border-border/80 bg-card/85 shadow-xs hover:border-primary/40 transition-colors p-5 sm:p-6 rounded-2xl"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {rev.authorPhotoUrl ? (
                        <img
                          src={rev.authorPhotoUrl}
                          alt={rev.authorName}
                          className="w-10 h-10 rounded-full object-cover border border-border shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-primary/10 text-primary font-bold text-sm flex items-center justify-center shrink-0">
                          {rev.authorName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm text-foreground truncate">
                          {rev.authorName}
                        </h3>
                        <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                          <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                          <span className="truncate">{rev.subtitle}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 text-amber-500 shrink-0" aria-label={`${rev.rating} out of 5 stars`}>
                      {[...Array(rev.rating)].map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-amber-500" />
                      ))}
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed line-clamp-6 italic">
                    &ldquo;{rev.text}&rdquo;
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-border/50 text-[11px] text-muted-foreground flex items-center justify-between">
                  <span className="truncate">{rev.subtitle}</span>
                  <span
                    className={cn(
                      'text-[10px] uppercase font-semibold tracking-wider shrink-0',
                      isDarkTheme ? 'text-blue-300' : 'text-blue-600 dark:text-blue-400'
                    )}
                  >
                    {rev.sourceLabel}
                  </span>
                </div>
              </Card>
            ))}
          </div>

          {mergedReviews.length > 1 && (
            <div className="pt-4 flex items-center justify-center gap-2">
              {mergedReviews.map((rev, idx) => (
                <button
                  key={`rev-dot-${rev.id}`}
                  type="button"
                  onClick={() => scrollToSlide(idx)}
                  aria-label={`Go to review ${idx + 1}`}
                  aria-current={idx === activeIndex ? 'true' : undefined}
                  className={cn(
                    'h-2 rounded-full transition-all cursor-pointer',
                    idx === activeIndex
                      ? 'w-6 bg-primary'
                      : 'w-2 bg-muted-foreground/30 hover:bg-muted-foreground/60'
                  )}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

import * as React from 'react';
import type { Metadata } from 'next';
import { ShieldAlert } from 'lucide-react';
import { buildGuestMatchGalleryPayload } from '@/services/ai/face-search-media.service';
import { GuestMatchGalleryClient } from '@/components/guest/guest-match-gallery-client';

export const dynamic = 'force-dynamic';

interface MatchGalleryPageProps {
  params: Promise<{ token: string }>;
}

export async function generateMetadata(props: MatchGalleryPageProps): Promise<Metadata> {
  const { token } = await props.params;
  const res = await buildGuestMatchGalleryPayload(decodeURIComponent(token));
  if (!res.ok) {
    return { title: 'Guest Photo Gallery | FRAMIQ' };
  }
  return {
    title: `${res.data.guest.guestName} Photos | ${res.data.studio.name}`,
    description: `Personal event photo match gallery by ${res.data.studio.name}.`,
  };
}

export default async function GuestMatchGalleryPage(props: MatchGalleryPageProps) {
  const { token } = await props.params;
  const decodedToken = decodeURIComponent(token);
  const res = await buildGuestMatchGalleryPayload(decodedToken);

  if (!res.ok) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border bg-card p-6 text-center space-y-3 shadow-sm">
          <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold">Gallery Link Unavailable</h1>
          <p className="text-xs text-muted-foreground leading-relaxed">{res.error}</p>
          <p className="text-[11px] text-muted-foreground pt-2 border-t">
            Powered by FRAMIQ &bull; Pratima Entertainment &amp; Technology
          </p>
        </div>
      </div>
    );
  }

  return <GuestMatchGalleryClient matchToken={decodedToken} initialPayload={res.data} />;
}

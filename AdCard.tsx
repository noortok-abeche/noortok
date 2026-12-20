import { useRef, useEffect, useState } from 'react';
import { ExternalLink, BadgeDollarSign, Eye, TrendingUp } from 'lucide-react';
import type { Ad } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { logAdImpression } from '@/lib/ads';

interface AdCardProps {
  ad: Ad;
}

const GOLD = '#FFD700';

export function AdCard({ ad }: AdCardProps) {
  const { session } = useAuth();
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewCounted, setViewCounted] = useState(false);

  useEffect(() => {
    if (viewCounted || !containerRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting && entry.intersectionRatio >= 0.7) {
          const timer = setTimeout(() => {
            void registerAdView(ad, session?.user.id);
            void logAdImpression(ad.id, 'feed', session?.user.id);
            setViewCounted(true);
          }, 5000);
          return () => clearTimeout(timer);
        }
      },
      { threshold: [0.7] }
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ad, viewCounted, session?.user.id]);

  const handleCTAClick = () => {
    if (ad.cta_link) {
      window.open(ad.cta_link, '_blank');
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full snap-start snap-always overflow-hidden bg-black"
    >
      <img
        src={ad.image_url}
        alt={ad.title}
        className="h-full w-full object-cover"
        loading="lazy"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/70" />

      {/* Yellow "إعلان ممول" badge - top right */}
      <div className="absolute top-14 right-3 z-20 flex items-center gap-1.5 rounded-full px-3 py-1.5 backdrop-blur-md" style={{ backgroundColor: 'rgba(255,215,0,0.9)' }}>
        <BadgeDollarSign className="w-4 h-4 text-black" />
        <span className="text-xs font-bold text-black">إعلان ممول</span>
      </div>

      {/* Company name - top left */}
      <div className="absolute top-14 left-3 z-20 rounded-full bg-black/50 backdrop-blur-md px-3 py-1.5">
        <span className="text-xs font-bold text-white truncate max-w-[140px]">{ad.company_name}</span>
      </div>

      {/* Right action bar */}
      <div className="absolute bottom-24 right-3 flex flex-col items-center gap-5 z-20">
        <div className="flex flex-col items-center gap-1">
          <div className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center">
            <Eye className="w-6 h-6 text-white" />
          </div>
          <span className="text-white text-xs font-semibold">{formatCount(ad.views_count)}</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <div className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center">
            <TrendingUp className="w-6 h-6" style={{ color: GOLD }} />
          </div>
          <span className="text-white text-xs font-semibold">ممول</span>
        </div>
      </div>

      {/* Bottom info + CTA */}
      <div className="absolute bottom-20 left-0 right-16 px-4 z-10" dir="rtl">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: GOLD }}>
            <BadgeDollarSign className="w-4 h-4 text-black" />
          </div>
          <span className="text-white font-bold text-sm">{ad.company_name}</span>
        </div>
        <p className="text-white/95 text-sm mb-3 leading-relaxed font-medium">{ad.title}</p>
        <button
          onClick={handleCTAClick}
          className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 font-bold text-sm active:scale-95 transition-transform"
          style={{ backgroundColor: GOLD, color: '#000' }}
        >
          {ad.cta_label}
          <ExternalLink className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

const viewedAds = new Set<string>();

async function registerAdView(ad: Ad, viewerId?: string) {
  if (viewedAds.has(ad.id)) return;
  viewedAds.add(ad.id);

  if (!viewerId) return;
  const { error } = await supabase.rpc('process_ad_revenue', { p_ad_id: ad.id });
  if (error) console.error('ad revenue failed', error);
}

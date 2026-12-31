import { useRef, useEffect, useState } from 'react';
import { BadgeDollarSign, ExternalLink } from 'lucide-react';
import type { Ad } from '@/lib/types';
import { logAdImpression } from '@/lib/ads';
import { useAuth } from '@/lib/auth';

interface BannerAdProps {
  ad: Ad;
}

export function BannerAd({ ad }: BannerAdProps) {
  const { session } = useAuth();
  const containerRef = useRef<HTMLDivElement>(null);
  const [logged, setLogged] = useState(false);

  useEffect(() => {
    if (logged || !containerRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && entries[0].intersectionRatio >= 0.7) {
          const timer = setTimeout(() => {
            logAdImpression(ad.id, 'banner', session?.user.id);
            setLogged(true);
          }, 2000);
          return () => clearTimeout(timer);
        }
      },
      { threshold: [0.7] },
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [ad.id, logged, session?.user.id]);

  const handleClick = () => {
    if (ad.cta_link) window.open(ad.cta_link, '_blank');
  };

  return (
    <div
      ref={containerRef}
      className="flex items-center gap-3 rounded-2xl bg-neutral-900 border border-neutral-800 p-3 mx-4 my-2"
      dir="rtl"
    >
      <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: '#FFD700' }}>
        <BadgeDollarSign className="w-5 h-5 text-black" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-white text-xs font-bold truncate">{ad.company_name}</p>
        <p className="text-white/60 text-[11px] truncate">{ad.title}</p>
      </div>
      <button
        onClick={handleClick}
        className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold active:scale-90 transition-transform"
        style={{ backgroundColor: '#FFD700', color: '#000' }}
      >
        {ad.cta_label}
        <ExternalLink className="w-3 h-3 inline mr-1" />
      </button>
    </div>
  );
}

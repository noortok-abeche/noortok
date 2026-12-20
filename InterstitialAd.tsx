import { useEffect, useState, useRef } from 'react';
import { X, BadgeDollarSign, ExternalLink, Eye } from 'lucide-react';
import type { Ad } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { logAdImpression, markInterstitialShown } from '@/lib/ads';
import { useAuth } from '@/lib/auth';

interface InterstitialAdProps {
  ad: Ad;
  onClose: () => void;
}

export function InterstitialAd({ ad, onClose }: InterstitialAdProps) {
  const { session } = useAuth();
  const [countdown, setCountdown] = useState(3);
  const [canClose, setCanClose] = useState(false);
  const loggedRef = useRef(false);

  useEffect(() => {
    if (!loggedRef.current) {
      loggedRef.current = true;
      logAdImpression(ad.id, 'interstitial', session?.user.id);
      markInterstitialShown();
    }

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          setCanClose(true);
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [ad.id, session?.user.id]);

  const handleCTAClick = () => {
    if (ad.cta_link) window.open(ad.cta_link, '_blank');
  };

  return (
    <div className="fixed inset-0 z-[20000] bg-black flex flex-col items-center justify-center" dir="rtl">
      <img
        src={ad.image_url}
        alt={ad.title}
        className="absolute inset-0 h-full w-full object-cover opacity-60"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/30 to-black/80" />

      {/* Sponsored badge */}
      <div className="absolute top-6 right-4 z-10 flex items-center gap-1.5 rounded-full px-3 py-1.5" style={{ backgroundColor: 'rgba(255,215,0,0.9)' }}>
        <BadgeDollarSign className="w-4 h-4 text-black" />
        <span className="text-xs font-bold text-black">إعلان ممول</span>
      </div>

      {/* Close button */}
      <button
        onClick={onClose}
        disabled={!canClose}
        className="absolute top-6 left-4 z-10 w-10 h-10 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center active:scale-90 transition-transform disabled:opacity-30"
      >
        {canClose ? <X className="w-5 h-5 text-white" /> : (
          <span className="text-white text-sm font-bold">{countdown}</span>
        )}
      </button>

      {/* Ad content */}
      <div className="relative z-10 flex flex-col items-center px-6 max-w-sm">
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4" style={{ backgroundColor: '#FFD700' }}>
          <BadgeDollarSign className="w-8 h-8 text-black" />
        </div>
        <p className="text-white font-bold text-lg mb-2 text-center">{ad.company_name}</p>
        <p className="text-white/90 text-sm mb-6 text-center leading-relaxed">{ad.title}</p>
        <button
          onClick={handleCTAClick}
          className="inline-flex items-center gap-2 rounded-xl px-6 py-3 font-bold text-sm active:scale-95 transition-transform"
          style={{ backgroundColor: '#FFD700', color: '#000' }}
        >
          {ad.cta_label}
          <ExternalLink className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1.5 mt-6 text-white/50">
          <Eye className="w-3.5 h-3.5" />
          <span className="text-xs">إعلان من NoorTok — محتوى حلال</span>
        </div>
      </div>
    </div>
  );
}

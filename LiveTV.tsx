import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ChevronLeft, Tv, Play, Loader2, VolumeX, Volume2,
  Maximize, Minimize, Radio, AlertCircle, Wifi,
} from 'lucide-react';
import Hls from 'hls.js';
import { LiveStreamPanel } from '@/components/LiveStreamPanel';

interface LiveTVProps {
  onBack: () => void;
}

type LiveChannel = {
  id: string;
  name: string;
  nameAr: string;
  description: string;
  category: string;
  streamUrl: string;
  logoUrl: string;
};

const LOGOS = {
  teleTchad: '/logo-teletchad.png',
  alJazeera: '/logo-aljazeera.png',
  france24: '/logo-france24.png',
};

const channels: LiveChannel[] = [
  {
    id: 'tele-tchad',
    name: 'Télé Tchad',
    nameAr: 'تلفزيون تشاد',
    description: 'التلفزيون الوطني التشادي',
    category: 'تشاد',
    streamUrl: 'https://strhlslb01.streamakaci.tv/str_tchad_tchad/str_tchad_multi/playlist.m3u8',
    logoUrl: LOGOS.teleTchad,
  },
  {
    id: 'al-jazeera',
    name: 'Al Jazeera',
    nameAr: 'قناة الجزيرة',
    description: 'قناة إخبارية عربية',
    category: 'أخبار',
    streamUrl: 'https://live-hls-apps-aja-fa.getaj.net/AJA/index.m3u8',
    logoUrl: LOGOS.alJazeera,
  },
  {
    id: 'france24',
    name: 'France 24',
    nameAr: 'فرانس 24',
    description: 'قناة إخبارية فرنسية بالعربية',
    category: 'أخبار',
    streamUrl: 'https://static.france24.com/live/F24_AR_HI_HLS/live_tv.m3u8',
    logoUrl: LOGOS.france24,
  },
];

const fallbackUrls: Record<string, string[]> = {
  'al-jazeera': [
    'https://live-hls-apps-aja-fa.getaj.net/AJA/index.m3u8',
    'https://live-hls-web-aja.getaj.net/AJA/index.m3u8',
    'https://live-hls-v3-aja.getaj.net/AJA-V3/index.m3u8',
    'https://live-hls-web-aja-fa.thehlive.com/AJA/index.m3u8',
  ],
  'france24': [
    'https://static.france24.com/live/F24_AR_HI_HLS/live_tv.m3u8',
    'https://tvso.world/fr24arabic.m3u8',
    'https://dwstreamerson-lh.akamaihd.net/i/dwstreamer_live3@42102/master.m3u8',
  ],
  'tele-tchad': [
    'https://strhlslb01.streamakaci.tv/str_tchad_tchad/str_tchad_multi/playlist.m3u8',
  ],
};

export function LiveTV({ onBack }: LiveTVProps) {
  const [activeChannel, setActiveChannel] = useState<LiveChannel | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playerState, setPlayerState] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle');
  const [showControls, setShowControls] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackIndexRef = useRef(0);

  // Initialize / destroy HLS player when active channel changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeChannel) {
      setPlayerState('idle');
      return;
    }

    const urls = fallbackUrls[activeChannel.id] ?? [activeChannel.streamUrl];
    fallbackIndexRef.current = 0;

    const tryStream = (urlIdx: number) => {
      if (urlIdx >= urls.length) {
        setPlayerState('error');
        return;
      }

      setPlayerState('loading');

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      const streamUrl = urls[urlIdx];

      // Native HLS (Safari, iOS)
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = streamUrl;
        video.muted = isMuted;
        video.play().then(() => setPlayerState('playing')).catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().then(() => setPlayerState('playing')).catch(() => {
            fallbackIndexRef.current = urlIdx + 1;
            tryStream(urlIdx + 1);
          });
        });
        return;
      }

      // hls.js for other browsers
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 30,
          maxBufferLength: 30,
          maxMaxBufferLength: 60,
          startLevel: -1,
          abrEwmaDefaultEstimate: 1000000,
        });
        hlsRef.current = hls;

        hls.loadSource(streamUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          video.muted = isMuted;
          video.play().then(() => setPlayerState('playing')).catch(() => {
            video.muted = true;
            setIsMuted(true);
            video.play().then(() => setPlayerState('playing')).catch(() => {
              fallbackIndexRef.current = urlIdx + 1;
              tryStream(urlIdx + 1);
            });
          });
        });

        let retryCount = 0;
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                if (retryCount < 2) {
                  retryCount++;
                  hls.startLoad();
                } else {
                  fallbackIndexRef.current = urlIdx + 1;
                  tryStream(urlIdx + 1);
                }
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                hls.recoverMediaError();
                break;
              default:
                fallbackIndexRef.current = urlIdx + 1;
                tryStream(urlIdx + 1);
                break;
            }
          }
        });
      } else {
        setPlayerState('error');
      }
    };

    tryStream(0);

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChannel?.id]);

  // Sync mute
  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = isMuted;
  }, [isMuted]);

  // Fullscreen tracking
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // Auto-hide controls
  const showControlsTemporarily = useCallback(() => {
    setShowControls(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = setTimeout(() => setShowControls(false), 4000);
  }, []);

  useEffect(() => {
    if (playerState === 'playing') showControlsTemporarily();
    return () => { if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current); };
  }, [showControlsTemporarily, playerState]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  };

  const handleChannelSelect = (channel: LiveChannel) => {
    if (activeChannel?.id === channel.id) return;
    setActiveChannel(channel);
  };

  const handleRetry = () => {
    if (activeChannel) setActiveChannel({ ...activeChannel });
  };

  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-black text-white overflow-y-auto no-scrollbar" dir="rtl">
      {/* Gold particle background */}
      <div className="pointer-events-none fixed inset-0 opacity-[0.07]">
        {Array.from({ length: 20 }).map((_, i) => (
          <div key={i} className="absolute rounded-full bg-[#FFD700]" style={{ width: `${1 + (i % 3)}px`, height: `${1 + (i % 3)}px`, top: `${(i * 37) % 100}%`, left: `${(i * 53) % 100}%` }} />
        ))}
      </div>

      <div className="relative mx-auto min-h-full w-full max-w-md pb-6">
        {/* Header */}
        <div className="sticky top-0 z-30 bg-black/90 backdrop-blur-lg">
          <div className="flex items-center justify-between px-4 pt-5 pb-3">
            <button onClick={onBack} className="text-white/60 active:scale-90 transition-transform">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <h1 className="text-xl font-black tracking-wide flex items-center gap-2" style={{ color: '#FFD700', textShadow: '0 0 20px rgba(255,215,0,0.3)' }}>
              <Tv className="h-5 w-5" />
              التلفاز المباشر
            </h1>
            <span className="w-5" />
          </div>
        </div>

        {/* ─── Video Player (top) ─── */}
        <div className="px-4 pt-2">
          <div
            ref={containerRef}
            className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-[#FFD700]/20"
            onClick={() => playerState === 'playing' && showControlsTemporarily()}
            onMouseMove={() => playerState === 'playing' && showControlsTemporarily()}
          >
            <video
              ref={videoRef}
              className="h-full w-full object-contain bg-black"
              playsInline
            />

            {/* Idle state — prompt to pick a channel */}
            {playerState === 'idle' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-[#111] to-black z-10 px-6 text-center">
                <div className="w-16 h-16 rounded-2xl bg-[#FFD700]/15 border border-[#FFD700]/30 flex items-center justify-center mb-4">
                  <Tv className="h-8 w-8" style={{ color: '#FFD700' }} strokeWidth={1.5} />
                </div>
                <p className="text-white font-bold text-base mb-1">اختر قناة للمشاهدة</p>
                <p className="text-white/40 text-xs">انقر على إحدى القنوات بالأسفل لبدء البث المباشر</p>
              </div>
            )}

            {/* Loading */}
            {playerState === 'loading' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-10">
                <Loader2 className="h-10 w-10 animate-spin text-[#FFD700] mb-3" />
                <p className="text-white/60 text-sm">جاري تحميل البث...</p>
                <p className="text-[#FFD700]/40 text-xs mt-1">{activeChannel?.nameAr}</p>
              </div>
            )}

            {/* Error */}
            {playerState === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-10 px-6 text-center">
                <AlertCircle className="h-10 w-10 text-red-500 mb-3" />
                <p className="text-white/80 text-sm font-semibold">تعذر تشغيل البث</p>
                <p className="text-white/40 text-xs mt-1">قد تكون القناة غير متاحة حالياً</p>
                <button
                  onClick={handleRetry}
                  className="mt-4 rounded-xl bg-[#FFD700] text-black px-5 py-2 text-sm font-bold active:scale-95 transition-transform"
                >
                  إعادة المحاولة
                </button>
              </div>
            )}

            {/* Top overlay — live badge + channel name */}
            {playerState === 'playing' && (
              <div className={`absolute top-0 left-0 right-0 z-10 bg-gradient-to-b from-black/70 to-transparent transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0'}`}>
                <div className="flex items-center justify-between px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="flex items-center gap-1.5 rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-black text-white">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                      مباشر
                    </span>
                    <span className="text-white text-sm font-bold">{activeChannel?.nameAr}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom controls */}
            {playerState === 'playing' && (
              <div className={`absolute bottom-0 left-0 right-0 z-10 bg-gradient-to-t from-black/70 to-transparent transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0'}`}>
                <div className="flex items-center justify-between px-4 py-3">
                  <button
                    onClick={(e) => { e.stopPropagation(); setIsMuted(!isMuted); }}
                    className="w-9 h-9 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform"
                  >
                    {isMuted ? <VolumeX className="h-4 w-4 text-white" /> : <Volume2 className="h-4 w-4 text-white" />}
                  </button>
                  <span className="text-white/70 text-xs font-medium mr-auto mr-2">
                    {isMuted ? 'مكتوم — انقر لتفعيل الصوت' : 'الصوت مفعّل'}
                  </span>
                  <button
                    onClick={(e) => { e.stopPropagation(); toggleFullscreen(); }}
                    className="w-9 h-9 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform"
                  >
                    {isFullscreen ? <Minimize className="h-4 w-4 text-white" /> : <Maximize className="h-4 w-4 text-white" />}
                  </button>
                </div>
              </div>
            )}

            {/* Tap-to-unmute hint */}
            {playerState === 'playing' && isMuted && showControls && (
              <button
                onClick={(e) => { e.stopPropagation(); setIsMuted(false); }}
                className="absolute inset-0 z-5 flex items-center justify-center"
              >
                <div className="flex flex-col items-center gap-2 rounded-2xl bg-black/50 backdrop-blur-sm px-6 py-4">
                  <Volume2 className="h-8 w-8 text-white" />
                  <span className="text-white text-sm font-bold">انقر لتفعيل الصوت</span>
                </div>
              </button>
            )}
          </div>

          {/* Active channel info bar below player */}
          {activeChannel && (
            <div className="flex items-center justify-between mt-3 px-1">
              <div className="flex items-center gap-2.5">
                <div className="w-11 h-11 rounded-full bg-white/95 flex items-center justify-center shrink-0 overflow-hidden">
                  <img src={activeChannel.logoUrl} alt={activeChannel.name} className="w-full h-full object-contain p-1" />
                </div>
                <div>
                  <h3 className="text-white font-bold text-sm">{activeChannel.nameAr}</h3>
                  <p className="text-white/40 text-xs mt-0.5">{activeChannel.description}</p>
                </div>
              </div>
              {playerState === 'playing' && (
                <div className="flex items-center gap-1.5 rounded-full bg-green-500/15 border border-green-500/30 px-2.5 py-1">
                  <Wifi className="h-3 w-3 text-green-400" />
                  <span className="text-green-400 text-[10px] font-bold">HD</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ─── Channel list (below player) ─── */}
        <div className="px-4 pt-5">
          <div className="flex items-center gap-2 mb-3">
            <Radio className="h-4 w-4 text-[#FFD700]" />
            <h2 className="text-sm font-bold text-white">القنوات المتاحة</h2>
            <span className="text-xs text-[#FFD700]/50">({channels.length})</span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {channels.map((channel) => (
              <ChannelCard
                key={channel.id}
                channel={channel}
                isActive={activeChannel?.id === channel.id}
                isPlaying={playerState === 'playing'}
                onSelect={handleChannelSelect}
              />
            ))}
          </div>
        </div>

        <LiveStreamPanel />

        <p className="text-center text-[#FFD700]/30 text-[11px] mt-6">
          التلفاز المباشر — محتوى حلال 24/7
        </p>
      </div>
    </div>
  );
}

function ChannelCard({ channel, isActive, isPlaying, onSelect }: {
  channel: LiveChannel;
  isActive: boolean;
  isPlaying: boolean;
  onSelect: (ch: LiveChannel) => void;
}) {
  return (
    <button
      onClick={() => onSelect(channel)}
      className={`group relative flex flex-col items-center gap-2 rounded-xl border bg-[#1a1a1a] p-3 transition-all active:scale-95 ${
        isActive ? 'border-[#FFD700]' : 'border-[#FFD700]/15'
      }`}
    >
      {/* Logo */}
      <div className="relative shrink-0">
        <div className={`w-14 h-14 rounded-full bg-white/95 flex items-center justify-center overflow-hidden border-2 transition-colors ${isActive ? 'border-[#FFD700]' : 'border-white/10'}`}>
          <img src={channel.logoUrl} alt={channel.name} className="w-full h-full object-contain p-1.5" />
        </div>
        {isActive && isPlaying && (
          <span className="absolute -top-1 -right-1 flex items-center gap-1 rounded-full bg-red-500 px-1.5 py-0.5 text-[8px] font-black text-white shadow-lg">
            <span className="w-1 h-1 rounded-full bg-white animate-pulse" />
            LIVE
          </span>
        )}
      </div>

      {/* Name */}
      <span className="text-center text-xs font-semibold text-white leading-tight">{channel.nameAr}</span>

      {/* Active indicator */}
      {isActive && (
        <span className="text-[10px] text-[#FFD700] font-bold flex items-center gap-0.5">
          <Play className="h-2.5 w-2.5 fill-current" />
          يشغل الآن
        </span>
      )}
    </button>
  );
}

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Play, Pause, Music, Camera, Loader2 } from 'lucide-react';
import type { Video } from '@/lib/types';
import { getOrCreateVideoSound, getSound, loadSoundVideos, type Sound } from '@/lib/sounds';

const RED = '#FE2C55';

export type SoundTarget = { soundId: string } | { videoId: string };

interface SoundPageProps {
  target: SoundTarget;
  isGuest: boolean;
  onClose: () => void;
  onGuestAction: () => void;
  onUseSound: (sound: Sound) => void;
  onOpenVideo: (video: Video) => void;
}

export function SoundPage({ target, isGuest, onClose, onGuestAction, onUseSound, onOpenVideo }: SoundPageProps) {
  const [sound, setSound] = useState<Sound | null>(null);
  const [videos, setVideos] = useState<Video[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'guest'>('loading');
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let s: Sound | null;
        if ('soundId' in target) s = await getSound(target.soundId);
        else if (isGuest) { if (!cancelled) setState('guest'); return; }
        else s = await getOrCreateVideoSound(target.videoId);
        if (!s) throw new Error('missing');
        const vids = await loadSoundVideos(s.id, s.source_video_id);
        if (cancelled) return;
        setSound(s);
        setVideos(vids);
        setState('ready');
      } catch (e) {
        console.error('sound page load failed', e);
        if (!cancelled) setState('error');
      }
    })();
    return () => { cancelled = true; audioRef.current?.pause(); };
  }, [target, isGuest]);

  const togglePlay = () => {
    if (!sound) return;
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio(sound.audio_url);
      audioRef.current.onended = () => setPlaying(false);
    }
    audioRef.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  const handleUse = () => {
    if (!sound) return;
    if (isGuest) { onGuestAction(); return; }
    audioRef.current?.pause();
    onUseSound(sound);
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-black flex flex-col animate-slide-up" dir="rtl">
      <div className="max-w-md w-full mx-auto flex flex-col h-full">
        <div className="flex items-center gap-3 px-4 pt-5 pb-3">
          <button onClick={onClose} className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center active:scale-90 transition-transform">
            <ArrowRight className="w-5 h-5 text-white" />
          </button>
          <h1 className="text-white font-bold text-base">الصوت</h1>
        </div>

        {state === 'loading' && (
          <div className="flex-1 flex items-center justify-center"><Loader2 className="w-7 h-7 text-white/50 animate-spin" /></div>
        )}

        {(state === 'error' || state === 'guest') && (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
            <Music className="w-10 h-10 text-white/30 mb-3" />
            <p className="text-white/80 text-sm mb-4">
              {state === 'guest' ? 'سجّل الدخول لاستكشاف هذا الصوت واستخدامه.' : 'هذا الصوت غير متاح حاليًا.'}
            </p>
            {state === 'guest' && (
              <button onClick={onGuestAction} className="px-6 h-10 rounded-full text-white text-sm font-bold" style={{ backgroundColor: RED }}>
                تسجيل الدخول
              </button>
            )}
          </div>
        )}

        {state === 'ready' && sound && (
          <>
            <div className="flex items-center gap-4 px-4 py-4">
              <button
                onClick={togglePlay}
                className="relative w-24 h-24 shrink-0 rounded-2xl bg-gradient-to-br from-[#25F4EE]/50 via-neutral-900 to-[#FE2C55]/50 flex items-center justify-center shadow-lg active:scale-95 transition-transform"
              >
                <div className={`w-14 h-14 rounded-full bg-black/60 flex items-center justify-center ${playing ? 'animate-spin' : ''}`} style={{ animationDuration: '4s' }}>
                  {playing ? <Pause className="w-6 h-6 text-white fill-white" /> : <Play className="w-6 h-6 text-white fill-white" />}
                </div>
              </button>
              <div className="min-w-0">
                <h2 className="text-white font-bold text-lg leading-tight line-clamp-2">{sound.title}</h2>
                <p className="text-white/50 text-sm mt-1">{videos.length} فيديو</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto pb-28">
              {videos.length === 0 ? (
                <p className="text-center text-white/50 text-sm py-12">كن أول من ينشر فيديو بهذا الصوت.</p>
              ) : (
                <div className="grid grid-cols-3 gap-0.5">
                  {videos.map((v) => (
                    <button key={v.id} onClick={() => onOpenVideo(v)} className="relative aspect-[3/4] bg-neutral-900 overflow-hidden group">
                      {(v.poster_url || v.image_url) && (
                        <img src={v.poster_url || v.image_url} alt={v.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" loading="lazy" />
                      )}
                      <span className="absolute bottom-1 right-1.5 flex items-center gap-0.5 text-white text-[11px] font-semibold drop-shadow">
                        <Play className="w-3 h-3 fill-white" />{v.views_count}
                      </span>
                      {v.id === sound.source_video_id && (
                        <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded text-[10px] font-bold text-black bg-[#FFD700]">الأصلي</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="fixed bottom-0 left-0 right-0 pb-6 pt-3 bg-gradient-to-t from-black via-black/90 to-transparent">
              <div className="max-w-md mx-auto px-6">
                <button
                  onClick={handleUse}
                  className="w-full h-12 rounded-full text-white font-bold flex items-center justify-center gap-2 shadow-lg shadow-[#FE2C55]/30 active:scale-[0.98] transition-transform"
                  style={{ backgroundColor: RED }}
                >
                  <Camera className="w-5 h-5" />
                  استخدم هذا الصوت
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

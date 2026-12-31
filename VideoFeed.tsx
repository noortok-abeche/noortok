import { useState, useCallback, useEffect, useRef, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { Heart, MessageCircle, Share2, Flag, Music, Plus, Check, Play, VolumeX, Volume2, Bookmark, Columns2, Scissors, Link2, X } from 'lucide-react';
import type { RemixMode } from '@/components/RemixRecorder';
import type { Video, Comment, Ad } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { followUser, unfollowUser, isFollowing } from '@/lib/follow';
import { AdCard } from '@/components/AdCard';
import { logAdImpression } from '@/lib/ads';
import { reportVideo } from '@/lib/moderation';
import { loadSettings } from '@/components/SettingsPage';

const REPORT_REASONS = [
  'محتوى جنسي أو خادش',
  'مخالف للآداب العامة',
  'عنف أو كراهية',
  'احتيال أو إزعاج',
];

interface VideoCardProps {
  video: Video;
  isLiked: boolean;
  isGuest: boolean;
  active: boolean;
  isFollowing: boolean;
  isMutual: boolean;
  onToggleFollow: () => void;
  onToggleLike: () => void;
  onOpenComments: () => void;
  onReport: () => void;
  onGuestAction: () => void;
  onSave?: (video: Video) => void;
  isSaved?: boolean;
  soundTitle?: string;
  onOpenSound?: () => void;
  onRemix?: (mode: RemixMode) => void;
  onOpenOriginal?: () => void;
  onOpenProfile?: () => void;
  creatorAvatar?: string | null;
}

function ActionButton({ onClick, label, children }: { onClick: (e: ReactMouseEvent) => void; label: string; children: ReactNode }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center active:scale-90 transition-transform">
      <div className="w-10 h-10 flex items-center justify-center drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)]">{children}</div>
      <span className="-mt-0.5 text-white text-[11px] font-semibold leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">{label}</span>
    </button>
  );
}

function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

export function VideoCard({ video, isLiked, isGuest, active, isFollowing: following, isMutual, onToggleFollow, onToggleLike, onOpenComments, onReport, onGuestAction, onSave, isSaved, soundTitle, onOpenSound, onRemix, onOpenOriginal, onOpenProfile, creatorAvatar }: VideoCardProps) {
  const openCreatorProfile = () => { if (video.user_id) onOpenProfile?.(); };
  const [shareSheet, setShareSheet] = useState(false);
  const [allowRemix, setAllowRemix] = useState(video.allow_remix !== false);
  const [remixSaving, setRemixSaving] = useState(false);
  const [remixError, setRemixError] = useState(false);

  const toggleAllowRemix = async () => {
    if (remixSaving) return;
    const next = !allowRemix;
    setRemixSaving(true);
    setRemixError(false);
    setAllowRemix(next);
    const { error } = await supabase.rpc('set_video_allow_remix', { p_video: video.id, p_allow: next });
    if (error) {
      console.error('allow remix toggle failed', error);
      setAllowRemix(!next);
      setRemixError(true);
    }
    setRemixSaving(false);
  };
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const [shared, setShared] = useState(false);
  const [saved, setSaved] = useState(isSaved ?? false);
  const [saveCount, setSaveCount] = useState(video.saves_count ?? 0);
  const [followBtnLoading, setFollowBtnLoading] = useState(false);
  const [likeCount, setLikeCount] = useState(video.likes_count);
  const [liked, setLiked] = useState(isLiked);

  const handleLike = () => {
    if (isGuest) { onGuestAction(); return; }
    onToggleLike();
    setLiked((prev) => !prev);
  };

  const handleComments = () => {
    if (isGuest) { onGuestAction(); return; }
    onOpenComments();
  };

  const handleReport = () => {
    if (isGuest) { onGuestAction(); return; }
    onReport();
  };

  const handleFollow = async () => {
    if (isGuest) { onGuestAction(); return; }
    if (!userId || !video.user_id || video.user_id === userId) return;
    setFollowBtnLoading(true);
    onToggleFollow();
    if (following) {
      await unfollowUser(userId, video.user_id);
    } else {
      await followUser(userId, video.user_id);
    }
    setFollowBtnLoading(false);
  };

  const handleSave = async () => {
    if (isGuest) { onGuestAction(); return; }
    const wasSaved = saved;
    setSaved(!wasSaved);
    setSaveCount((prev) => Math.max(0, prev + (wasSaved ? -1 : 1)));
    onSave?.(video);
    const { data, error } = await supabase.rpc('toggle_video_save', { p_video_id: video.id });
    if (error || !data?.success) {
      console.error('save toggle failed', error);
      setSaved(wasSaved);
      setSaveCount((prev) => Math.max(0, prev + (wasSaved ? 1 : -1)));
      onSave?.(video);
      return;
    }
    setSaved(!!data.saved);
    if (typeof data.saves_count === 'number') setSaveCount(data.saves_count);
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/video/${video.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ url: shareUrl, title: video.title });
      } else {
        await navigator.clipboard?.writeText(shareUrl);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      }
    } catch {
      // user cancelled share
    }
  };

  const [paused, setPaused] = useState(false);
  const [showPauseIcon, setShowPauseIcon] = useState(false);
  const [muted, setMuted] = useState(true);
  const [showUnmuteHint, setShowUnmuteHint] = useState(true);
  // Playback preferences from Settings (autoplay off / data saver on = don't autoplay)
  const prefsRef = useRef(loadSettings());
  const autoplayEnabled = prefsRef.current.autoplay && !prefsRef.current.dataSaver;
  const videoElRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewedRef = useRef(false);
  const viewCountRef = useRef(video.views_count);
  const [viewCount, setViewCount] = useState(video.views_count);
  const hasVideo = !!video.video_url;
  const posterSrc = video.poster_url || video.image_url;
  const isOwnVideo = video.user_id === userId;

  // Tap vs scroll detection refs
  const pointerStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const pauseIconTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!hasVideo) return;
    const el = videoElRef.current;
    const container = containerRef.current;
    if (!el || !container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6 && active) {
            // Increment view count once
            if (!viewedRef.current) {
              viewedRef.current = true;
              const newCount = viewCountRef.current + 1;
              viewCountRef.current = newCount;
              setViewCount(newCount);
              supabase.rpc('increment_video_views', { p_video_id: video.id }).then(() => {});
            }
            // Autoplay (unmuted first, muted fallback) unless disabled in settings;
            // when disabled the video shows paused with a play hint via tap handler
            if (!autoplayEnabled) {
              el.pause();
              setPaused(true);
              return;
            }
            el.muted = false;
            el.play().then(() => {
              setMuted(false);
              setPaused(false);
            }).catch(() => {
              el.muted = true;
              el.play().then(() => {
                setMuted(true);
                setShowUnmuteHint(true);
                setPaused(false);
              }).catch(() => {});
            });
          } else {
            el.pause();
            setPaused(true);
          }
        });
      },
      { threshold: [0, 0.6, 1.0] },
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, [hasVideo, active, autoplayEnabled]);

  const unmute = () => {
    if (!videoElRef.current) return;
    videoElRef.current.muted = false;
    videoElRef.current.volume = 1;
    setMuted(false);
    setShowUnmuteHint(false);
  };

  const toggleMute = () => {
    if (!videoElRef.current) return;
    if (videoElRef.current.muted) {
      unmute();
    } else {
      videoElRef.current.muted = true;
      setMuted(true);
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (!start) return;

    // Distinguish tap from scroll: if moved >10px or held >500ms, treat as scroll not tap
    const dx = Math.abs(e.clientX - start.x);
    const dy = Math.abs(e.clientY - start.y);
    const dt = Date.now() - start.t;
    if (dx > 10 || dy > 10 || dt > 500) return;

    e.stopPropagation();

    if (!hasVideo || !videoElRef.current) return;
    // First tap unmutes if currently muted
    if (videoElRef.current.muted) {
      unmute();
      return;
    }
    // Otherwise toggle play/pause
    if (videoElRef.current.paused) {
      videoElRef.current.play().then(() => setPaused(false)).catch(() => {});
    } else {
      videoElRef.current.pause();
      setPaused(true);
    }
    setShowPauseIcon(true);
    if (pauseIconTimerRef.current) clearTimeout(pauseIconTimerRef.current);
    pauseIconTimerRef.current = setTimeout(() => setShowPauseIcon(false), 800);
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full snap-start snap-always overflow-hidden bg-black"
      style={{ touchAction: 'pan-y' }}
    >
      {hasVideo ? (
        <div
          className="absolute inset-0"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
        >
          <video
            ref={videoElRef}
            src={video.video_url ?? undefined}
            poster={posterSrc}
            autoPlay={autoplayEnabled}
            muted
            loop
            playsInline
            preload={prefsRef.current.dataSaver ? 'none' : 'metadata'}
            className="h-full w-full object-cover select-none"
            style={{ pointerEvents: 'none' }}
          />
        </div>
      ) : (
        <img
          src={video.image_url}
          alt={video.title}
          className="h-full w-full object-cover select-none"
          loading="lazy"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/60 pointer-events-none" />

      {/* Pause icon flash on tap - TikTok style */}
      {hasVideo && showPauseIcon && paused && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-5">
          <div className="w-16 h-16 rounded-full bg-black/30 backdrop-blur-sm flex items-center justify-center animate-fade-in">
            <Play className="w-8 h-8 text-white fill-white ml-1" />
          </div>
        </div>
      )}

      {/* Unmute hint - appears when autoplay started muted, tap to enable sound */}
      {hasVideo && muted && showUnmuteHint && (
        <button
          onClick={unmute}
          className="absolute top-[calc(48px+env(safe-area-inset-top))] right-3 z-30 flex items-center gap-1.5 rounded-full bg-black/50 backdrop-blur-md px-3 py-2 active:scale-90 transition-transform"
          aria-label="تفعيل الصوت"
        >
          <VolumeX className="w-4 h-4 text-white" />
          <span className="text-white text-xs font-semibold">اضغط لتفعيل الصوت</span>
        </button>
      )}

      {/* Mute/Unmute toggle - always available for videos with sound */}
      {hasVideo && !showUnmuteHint && (
        <button
          onClick={toggleMute}
          className="absolute top-[calc(48px+env(safe-area-inset-top))] right-3 z-30 w-9 h-9 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center active:scale-90 transition-transform"
          aria-label={muted ? 'إلغاء الكتم' : 'كتم الصوت'}
        >
          {muted ? <VolumeX className="w-4 h-4 text-white" /> : <Volume2 className="w-4 h-4 text-white" />}
        </button>
      )}

      {/* Right action bar - TikTok order: Avatar, Like, Comments, Bookmark, Share */}
      <div className="absolute bottom-[calc(64px+env(safe-area-inset-bottom))] right-1.5 flex flex-col items-center gap-2.5 z-20">
        <div className="relative flex flex-col items-center mb-2">
          <button
            onClick={(e) => { e.stopPropagation(); openCreatorProfile(); }}
            aria-label="فتح الملف الشخصي"
            className="h-11 w-11 overflow-hidden rounded-full border-2 border-white bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform"
          >
            {creatorAvatar ? (
              <img src={creatorAvatar} alt={video.creator} className="h-full w-full object-cover" />
            ) : (
              <span className="text-white font-bold text-lg">{(video.creator || 'N').replace('@', '').charAt(0).toUpperCase()}</span>
            )}
          </button>
          {!isOwnVideo && video.user_id && video.user_id !== userId && (
            <button
              onClick={(e) => { e.stopPropagation(); handleFollow(); }}
              disabled={followBtnLoading}
              aria-label={following ? 'إلغاء المتابعة' : 'متابعة'}
              className={`absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-5 h-5 rounded-full shadow-md flex items-center justify-center hover:scale-110 active:scale-95 transition-transform disabled:opacity-50 ${following ? 'bg-white' : 'bg-[#FE2C55]'}`}
            >
              {following ? <Check className="w-3 h-3 text-[#FE2C55]" strokeWidth={4} /> : <Plus className="w-3 h-3 text-white" strokeWidth={4} />}
            </button>
          )}
        </div>

        {/* Like */}
        <ActionButton onClick={handleLike} label={formatCount(likeCount)}>
          <Heart className={`w-[33px] h-[33px] transition-all ${liked ? 'fill-[#FE2C55] text-[#FE2C55] scale-110' : 'fill-white text-white'}`} />
        </ActionButton>

        {/* Comments */}
        <ActionButton onClick={handleComments} label={formatCount(video.comments_count)}>
          <MessageCircle className="w-[31px] h-[31px] fill-white text-white" />
        </ActionButton>

        {/* Bookmark / Save */}
        <ActionButton onClick={handleSave} label={formatCount(saveCount)}>
          <Bookmark className={`w-[29px] h-[29px] transition-all ${saved ? 'fill-yellow-400 text-yellow-400 scale-110' : 'fill-white text-white'}`} />
        </ActionButton>

        {/* Share */}
        <ActionButton onClick={(e) => { e.stopPropagation(); setShareSheet(true); }} label={shared ? 'تم النسخ' : 'Partager'}>
          {shared ? <Check className="w-[30px] h-[30px] text-emerald-400" /> : <Share2 className="w-[29px] h-[29px] fill-white text-white" />}
        </ActionButton>

        {video.video_url && (
          <button
            onClick={(e) => { e.stopPropagation(); onOpenSound?.(); }}
            aria-label="فتح صفحة الصوت"
            className="mt-1 h-11 w-11 rounded-full p-[7px] bg-[conic-gradient(from_0deg,#1f1f1f,#3a3a3a,#1f1f1f,#3a3a3a,#1f1f1f)] shadow-lg animate-spin active:scale-90 transition-transform"
            style={{ animationDuration: '5s', animationPlayState: active && !paused ? 'running' : 'paused' }}
          >
            <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-neutral-700">
              {creatorAvatar ? (
                <img src={creatorAvatar} alt="" className="h-full w-full object-cover" />
              ) : (
                <Music className="w-3.5 h-3.5 text-white" />
              )}
            </span>
          </button>
        )}
      </div>

      {/* Bottom info - TikTok style LTR */}
      <div className="absolute bottom-[calc(64px+env(safe-area-inset-bottom))] left-0 right-16 px-4 z-10" dir="ltr">
        <button
          onClick={(e) => { e.stopPropagation(); openCreatorProfile(); }}
          className="block text-left text-white font-bold text-[16px] mb-1 hover:underline active:opacity-70"
        >
          {video.creator || '@noortok'}
        </button>
        <p className="text-white/90 text-sm mb-2 leading-relaxed">{video.title}</p>
        {video.remix_of && (
          <button
            onClick={(e) => { e.stopPropagation(); onOpenOriginal?.(); }}
            className="mb-2 inline-flex items-center gap-1.5 rounded-md bg-white/15 backdrop-blur px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/25 active:scale-95 transition"
            dir="rtl"
          >
            {video.remix_type === 'stitch' ? <Scissors className="w-3.5 h-3.5" /> : <Columns2 className="w-3.5 h-3.5" />}
            {video.remix_type === 'stitch' ? 'ستيتش' : 'ديو'} · شاهد الفيديو الأصلي
          </button>
        )}
        {/* Follow button row */}
        {!isOwnVideo && video.user_id && video.user_id !== userId && (
          <button
            onClick={handleFollow}
            disabled={followBtnLoading}
            className={`mb-2 rounded-md px-4 py-1 text-xs font-bold transition-all active:scale-95 ${
              following
                ? 'bg-white/15 text-white'
                : 'bg-[#FE2C55] text-white'
            }`}
          >
            {following
              ? (isMutual ? 'Mutual follows · متابعة متبادلة' : 'Following · متابع')
              : (isMutual ? 'Follow back · متابعة بالمقابل' : '+ Follow · متابعة')
            }
          </button>
        )}
        <div className="flex items-center gap-3 text-white/80 text-xs">
          <span className="flex items-center gap-1">
            <Play className="w-3 h-3 fill-white" />
            {formatCount(viewCount)}
          </span>
          {video.video_url && (
            <button
              onClick={(e) => { e.stopPropagation(); onOpenSound?.(); }}
              className="flex items-center gap-1.5 min-w-0 max-w-[70%] rounded-full bg-black/25 px-2 py-0.5 hover:bg-black/40 active:scale-95 transition"
            >
              <Music className="w-3 h-3 shrink-0 animate-spin" style={{ animationDuration: '4s' }} />
              <span className="truncate">{soundTitle ?? `الصوت الأصلي - ${video.creator}`}</span>
            </button>
          )}
        </div>
      </div>

      {shareSheet && (
        <div className="absolute inset-0 z-30 flex items-end bg-black/50 animate-fade-in" dir="rtl" onClick={(e) => { e.stopPropagation(); setShareSheet(false); }}>
          <div className="w-full rounded-t-3xl bg-neutral-950 px-4 pt-4 pb-8 animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-white font-bold text-base">مشاركة</h3>
              <button onClick={() => setShareSheet(false)} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center active:scale-90 transition-transform">
                <X className="w-4 h-4 text-white" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { key: 'link', label: shared ? 'تم النسخ' : 'نسخ / مشاركة الرابط', icon: shared ? Check : Link2, color: 'bg-sky-500', onClick: handleShare, show: true },
                { key: 'duet', label: 'ديو', icon: Columns2, color: 'bg-[#FE2C55]', onClick: () => { setShareSheet(false); if (isGuest) onGuestAction(); else onRemix?.('duet'); }, show: !!video.video_url && allowRemix },
                { key: 'stitch', label: 'ستيتش', icon: Scissors, color: 'bg-emerald-500', onClick: () => { setShareSheet(false); if (isGuest) onGuestAction(); else onRemix?.('stitch'); }, show: !!video.video_url && allowRemix },
                { key: 'report', label: 'إبلاغ', icon: Flag, color: 'bg-neutral-700', onClick: () => { setShareSheet(false); handleReport(); }, show: !isGuest },
              ].filter((o) => o.show).map(({ key, label, icon: Icon, color, onClick }) => (
                <button key={key} onClick={onClick} className="flex flex-col items-center gap-2 rounded-2xl py-3 hover:bg-white/5 active:scale-95 transition">
                  <span className={`w-14 h-14 rounded-full ${color} flex items-center justify-center shadow-lg`}>
                    <Icon className="w-6 h-6 text-white" />
                  </span>
                  <span className="text-white/90 text-xs font-semibold text-center leading-tight">{label}</span>
                </button>
              ))}
            </div>
            {video.video_url && isOwnVideo && (
              <button
                onClick={toggleAllowRemix}
                disabled={remixSaving}
                role="switch"
                aria-checked={allowRemix}
                className="mt-4 w-full flex items-center justify-between gap-3 rounded-xl bg-white/5 px-4 py-3 hover:bg-white/10 transition disabled:opacity-60"
              >
                <span className="text-right">
                  <span className="block text-sm font-semibold text-white">السماح بالديو والستيتش</span>
                  <span className="block text-xs text-white/50 mt-0.5">{remixError ? 'تعذر الحفظ، حاول مرة أخرى' : allowRemix ? 'الآخرون يستطيعون التسجيل مع فيديوك' : 'موقوف لهذا الفيديو'}</span>
                </span>
                <span className={`relative w-11 h-6 shrink-0 rounded-full transition-colors ${allowRemix ? 'bg-[#FE2C55]' : 'bg-neutral-600'}`}>
                  <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${allowRemix ? 'right-0.5' : 'right-[22px]'}`} />
                </span>
              </button>
            )}
            {video.video_url && !isOwnVideo && !allowRemix && (
              <p className="mt-4 text-center text-xs text-white/50">صاحب الفيديو أوقف الديو والستيتش</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface VideoFeedProps {
  videos: Video[];
  onOpenComments: (video: Video) => void;
  isGuest?: boolean;
  onGuestAction?: () => void;
  focusVideoId?: string;
  active?: boolean;
  onOpenSound?: (video: Video) => void;
  onRemix?: (video: Video, mode: RemixMode) => void;
  onOpenOriginal?: (videoId: string) => void;
  onOpenProfile?: (userId: string) => void;
}

export function VideoFeed({ videos, onOpenComments, isGuest = false, onGuestAction, focusVideoId, active = true, onOpenSound, onRemix, onOpenOriginal, onOpenProfile }: VideoFeedProps) {
  const [soundTitles, setSoundTitles] = useState<Record<string, string>>({});
  const [creatorAvatars, setCreatorAvatars] = useState<Record<string, string | null>>({});

  useEffect(() => {
    const ids = Array.from(new Set(videos.map((v) => v.user_id).filter((id): id is string => !!id)));
    if (ids.length === 0) return;
    supabase.from('public_profiles').select('user_id, avatar_url').in('user_id', ids).then(({ data, error }) => {
      if (error || !data) return;
      setCreatorAvatars(Object.fromEntries(data.map((u) => [u.user_id as string, (u.avatar_url as string | null) ?? null])));
    });
  }, [videos]);

  useEffect(() => {
    const ids = Array.from(new Set(videos.map((v) => v.sound_id).filter((id): id is string => !!id)));
    if (ids.length === 0) return;
    supabase.from('sounds').select('id, title').in('id', ids).then(({ data, error }) => {
      if (error || !data) return;
      setSoundTitles(Object.fromEntries(data.map((s) => [s.id as string, s.title as string])));
    });
  }, [videos]);

  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const [likedVideos, setLikedVideos] = useState<Set<string>>(new Set());
  const [savedVideos, setSavedVideos] = useState<Set<string>>(new Set());
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set());
  const [mutualSet, setMutualSet] = useState<Set<string>>(new Set());
  const [reportModal, setReportModal] = useState<Video | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSuccess, setReportSuccess] = useState<false | 'sent' | 'duplicate'>(false);
  const [reportError, setReportError] = useState('');
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const [ads, setAds] = useState<Ad[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase.from('ads').select('*').eq('status', 'approved').then(({ data }) => {
      if (data) setAds(data as Ad[]);
    });
  }, []);

  useEffect(() => {
    if (!userId) return;
    supabase
      .from('likes')
      .select('video_id')
      .eq('user_id', userId)
      .in('video_id', videos.map((v) => v.id))
      .then(({ data }) => {
        if (data) setLikedVideos(new Set(data.map((r) => r.video_id)));
      });
  }, [userId, videos]);

  // Load following state for all video creators
  useEffect(() => {
    if (!userId) return;
    const creatorIds = [...new Set(videos.map((v) => v.user_id).filter(Boolean))] as string[];
    if (creatorIds.length === 0) return;

    supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', userId)
      .in('following_id', creatorIds)
      .then(({ data }) => {
        if (data) setFollowingSet(new Set(data.map((r) => r.following_id)));
      });

    // Check mutual follows: which creators follow the user back
    supabase
      .from('follows')
      .select('follower_id')
      .eq('following_id', userId)
      .in('follower_id', creatorIds)
      .then(({ data }) => {
        if (data) setMutualSet(new Set(data.map((r) => r.follower_id)));
      });
  }, [userId, videos]);

  // Pause all videos when feed becomes inactive (e.g. camera opened)
  useEffect(() => {
    if (active) return;
    const container = containerRef.current;
    if (!container) return;
    const videos = container.querySelectorAll('video');
    videos.forEach((v) => {
      v.pause();
      v.muted = true;
    });
  }, [active]);

  // Scroll to focused video if requested (shared link)
  useEffect(() => {
    if (focusVideoId && containerRef.current) {
      const el = containerRef.current.querySelector(`[data-video-id="${focusVideoId}"]`);
      el?.scrollIntoView({ behavior: 'auto' });
    }
  }, [focusVideoId]);

  const feedItems: ({ type: 'video'; video: Video } | { type: 'ad'; ad: Ad })[] = [];
  let adIdx = 0;
  videos.filter((v) => !removedIds.has(v.id)).forEach((video, i) => {
    feedItems.push({ type: 'video', video });
    if ((i + 1) % 5 === 0 && adIdx < ads.length) {
      feedItems.push({ type: 'ad', ad: ads[adIdx] });
      adIdx++;
    }
  });

  const toggleLike = useCallback(async (video: Video) => {
    if (!userId) return;
    setLikedVideos((prev) => {
      const next = new Set(prev);
      if (next.has(video.id)) next.delete(video.id);
      else next.add(video.id);
      return next;
    });
    const { error } = await supabase.rpc('toggle_video_like', { p_video_id: video.id });
    if (error) console.error('like toggle failed', error);
  }, [userId]);

  const submitReport = async () => {
    if (!reportModal || !reportReason.trim()) return;
    setReportSubmitting(true);
    setReportError('');
    const reportedId = reportModal.id;
    const res = await reportVideo(reportedId, reportReason.trim());
    setReportSubmitting(false);
    if (!res.success) {
      setReportError('تعذر إرسال البلاغ. حاول مرة أخرى.');
      return;
    }
    if (res.auto_hidden) {
      setRemovedIds((prev) => new Set(prev).add(reportedId));
    }
    setReportSuccess(res.already_reported ? 'duplicate' : 'sent');
    setTimeout(() => {
      setReportModal(null);
      setReportSuccess(false);
      setReportReason('');
    }, 1600);
  };

  return (
    <>
      <div ref={containerRef} className="h-full snap-y snap-mandatory overflow-y-scroll scroll-smooth no-scrollbar">
        {feedItems.map((item, idx) => (
          <div
            key={item.type === 'video' ? item.video.id : `ad-${item.ad.id}-${idx}`}
            data-video-id={item.type === 'video' ? item.video.id : undefined}
            className="h-full w-full"
          >
            {item.type === 'video' ? (
              <VideoCard
                video={item.video}
                isLiked={likedVideos.has(item.video.id)}
                isSaved={savedVideos.has(item.video.id)}
                isGuest={isGuest}
                active={active}
                isFollowing={item.video.user_id ? followingSet.has(item.video.user_id) : false}
                isMutual={item.video.user_id ? mutualSet.has(item.video.user_id) : false}
                onToggleFollow={() => {
                  const creatorId = item.video.user_id;
                  if (!creatorId) return;
                  setFollowingSet((prev) => {
                    const next = new Set(prev);
                    if (next.has(creatorId)) next.delete(creatorId);
                    else next.add(creatorId);
                    return next;
                  });
                }}
                onToggleLike={() => toggleLike(item.video)}
                onOpenComments={() => onOpenComments(item.video)}
                onReport={() => { setReportModal(item.video); setReportSuccess(false); setReportError(''); }}
                soundTitle={item.video.sound_id ? soundTitles[item.video.sound_id] : undefined}
                onOpenSound={() => onOpenSound?.(item.video)}
                onRemix={(mode) => onRemix?.(item.video, mode)}
                onOpenOriginal={() => { if (item.video.remix_of) onOpenOriginal?.(item.video.remix_of); }}
                onOpenProfile={() => { if (item.video.user_id) onOpenProfile?.(item.video.user_id); }}
                creatorAvatar={item.video.user_id ? creatorAvatars[item.video.user_id] : null}
                onGuestAction={() => onGuestAction?.()}
                onSave={(v) => {
                  setSavedVideos((prev) => {
                    const next = new Set(prev);
                    if (next.has(v.id)) next.delete(v.id);
                    else next.add(v.id);
                    return next;
                  });
                }}
              />
            ) : (
              <AdCard ad={item.ad} />
            )}
          </div>
        ))}
        {feedItems.length === 0 && (
          <div className="h-full flex items-center justify-center text-white/60 text-center px-8">
            <div>
              <p className="text-2xl mb-2">لا توجد فيديوهات</p>
              <p className="text-sm">ابدأ برفع أول فيديو باستخدام زر +</p>
            </div>
          </div>
        )}
      </div>

      {/* Report modal */}
      {reportModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => setReportModal(null)}>
          <div
            className="w-full sm:max-w-md bg-neutral-900 rounded-t-3xl sm:rounded-3xl p-6 border border-neutral-800"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {reportSuccess ? (
              <div className="text-center py-8">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-emerald-500/20 flex items-center justify-center">
                  <Flag className="w-8 h-8 text-emerald-400" />
                </div>
                <p className="text-white text-lg font-semibold">{reportSuccess === 'duplicate' ? 'سبق أن أبلغت عن هذا الفيديو' : 'تم إرسال البلاغ'}</p>
                <p className="text-white/60 text-sm mt-1">شكراً لك، سيراجعه فريق الإدارة</p>
              </div>
            ) : (
              <>
                <h3 className="text-white text-xl font-bold mb-1">الإبلاغ عن الفيديو</h3>
                <p className="text-white/50 text-sm mb-5">"{reportModal.title}"</p>
                <div className="flex flex-wrap gap-2 mb-3">
                  {REPORT_REASONS.map((r) => (
                    <button
                      key={r}
                      onClick={() => setReportReason(r)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${reportReason === r ? 'bg-red-500 text-white' : 'bg-neutral-800 text-white/70 hover:bg-neutral-700'}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <textarea
                  placeholder="أو اكتب سبباً آخر"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  rows={3}
                  className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3 mb-4 text-sm outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-white/30 resize-none"
                />
                {reportError && <p className="text-red-400 text-xs mb-3">{reportError}</p>}
                <div className="flex gap-3">
                  <button
                    onClick={() => setReportModal(null)}
                    className="flex-1 py-3 rounded-xl bg-neutral-800 text-white font-semibold text-sm hover:bg-neutral-700 transition-colors"
                  >
                    إلغاء
                  </button>
                  <button
                    onClick={submitReport}
                    disabled={!reportReason.trim() || reportSubmitting}
                    className="flex-1 py-3 rounded-xl bg-red-500 text-white font-semibold text-sm hover:bg-red-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {reportSubmitting ? 'جاري الإرسال...' : 'إرسال البلاغ'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

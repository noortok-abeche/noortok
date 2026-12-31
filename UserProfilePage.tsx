import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, MessageCircle, Play, Heart, Lock, X, Loader2, Ban, ShieldOff } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { followUser, unfollowUser, isFollowing } from '@/lib/follow';
import type { Video } from '@/lib/types';
import { VideoFeed } from '@/components/VideoFeed';

interface UserProfilePageProps {
  userId: string;
  onBack: () => void;
  onMessage: (userId: string) => void;
  onOpenComments: (video: Video) => void;
  isGuest: boolean;
  onGuestAction: () => void;
}

interface PublicProfile {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  cover_url?: string | null;
  bio: string | null;
  is_private?: boolean | null;
}

function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

export function UserProfilePage({ userId, onBack, onMessage, onOpenComments, isGuest, onGuestAction }: UserProfilePageProps) {
  const { session } = useAuth();
  const me = session?.user.id ?? '';
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [videos, setVideos] = useState<Video[]>([]);
  const [followers, setFollowers] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [openVideoId, setOpenVideoId] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [showBlockMenu, setShowBlockMenu] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    const [profileRes, videosRes, followersRes, followingRes] = await Promise.all([
      supabase.from('public_profiles').select('user_id, display_name, avatar_url, cover_url, bio, is_private').eq('user_id', userId).maybeSingle(),
      supabase.from('videos').select('*').eq('user_id', userId).eq('status', 'approved').order('created_at', { ascending: false }).limit(60),
      supabase.from('follows').select('id', { count: 'exact', head: true }).eq('following_id', userId),
      supabase.from('follows').select('id', { count: 'exact', head: true }).eq('follower_id', userId),
    ]);
    if (profileRes.error || videosRes.error) {
      console.error('user profile load failed', profileRes.error ?? videosRes.error);
      setLoadError(true);
      setLoading(false);
      return;
    }
    const vids = (videosRes.data ?? []) as Video[];
    setProfile((profileRes.data as PublicProfile | null) ?? {
      user_id: userId,
      display_name: vids[0]?.creator ?? 'مستخدم',
      avatar_url: null,
      bio: null,
    });
    setVideos(vids);
    setFollowers(followersRes.count ?? 0);
    setFollowingCount(followingRes.count ?? 0);
    if (me && me !== userId) {
      setFollowing(await isFollowing(me, userId));
      const { data: blk } = await supabase
        .from('blocked_users')
        .select('blocked_id')
        .eq('blocker_id', me)
        .eq('blocked_id', userId)
        .maybeSingle();
      setBlocked(!!blk);
    }
    setLoading(false);
  }, [userId, me]);

  useEffect(() => { load(); }, [load]);

  const totalLikes = videos.reduce((s, v) => s + (v.likes_count || 0), 0);

  const toggleFollow = async () => {
    if (isGuest || !me) { onGuestAction(); return; }
    if (followBusy || isSelf) return;
    setFollowBusy(true);
    const next = !following;
    setFollowing(next);
    setFollowers((c) => Math.max(0, c + (next ? 1 : -1)));
    const ok = next ? await followUser(me, userId) : await unfollowUser(me, userId);
    if (!ok) {
      setFollowing(!next);
      setFollowers((c) => Math.max(0, c + (next ? -1 : 1)));
    }
    setFollowBusy(false);
  };

  const handleMessage = () => {
    if (isGuest || !me) { onGuestAction(); return; }
    onMessage(userId);
  };

  const handleBlock = async () => {
    if (blockBusy) return;
    setBlockBusy(true);
    const { error } = await supabase.from('blocked_users').insert({ blocked_id: userId });
    if (!error) setBlocked(true);
    setBlockBusy(false);
    setShowBlockMenu(false);
  };

  const handleUnblock = async () => {
    if (blockBusy) return;
    setBlockBusy(true);
    const { error } = await supabase.from('blocked_users').delete().eq('blocker_id', me).eq('blocked_id', userId);
    if (!error) setBlocked(false);
    setBlockBusy(false);
    setShowBlockMenu(false);
  };

  const name = profile?.display_name ?? '';
  const isSelf = me === userId;
  const privacyRestricted = !!profile?.is_private && !isSelf && !following;

  return (
    <div className="absolute inset-0 z-40 bg-black flex flex-col animate-fade-in" dir="rtl">
      <div className="flex items-center gap-3 px-4 pt-4 pb-3 shrink-0">
        <button onClick={onBack} aria-label="رجوع" className="w-9 h-9 rounded-full bg-neutral-900 flex items-center justify-center active:scale-90 transition-transform">
          <ArrowLeft className="w-5 h-5 text-white rotate-180" />
        </button>
        <h1 className="flex-1 text-center text-white text-base font-bold truncate">{name}</h1>
        {!isSelf && !isGuest && (
          <button
            onClick={() => setShowBlockMenu(true)}
            aria-label="خيارات"
            className="w-9 h-9 rounded-full bg-neutral-900 flex items-center justify-center active:scale-90 transition-transform"
          >
            <Ban className="w-4 h-4 text-white" />
          </button>
        )}
        {isSelf || isGuest ? <span className="w-9" /> : <span className="w-9" />}
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar pb-20">
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 text-white/50 animate-spin" />
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center py-24 px-8 text-center">
            <p className="text-white/70 text-sm mb-4">تعذر تحميل الملف الشخصي.</p>
            <button onClick={load} className="px-5 py-2 rounded-full bg-neutral-800 text-white text-sm font-semibold active:scale-95 transition-transform">
              إعادة المحاولة
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center px-6 pt-2 pb-5">
              <div className="relative mb-14 w-full">
                {profile?.cover_url ? (
                  <img src={profile.cover_url} alt="خلفية" className="h-32 w-full rounded-2xl object-cover" />
                ) : (
                  <div className="h-32 w-full rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-500 to-emerald-700" />
                )}
                <div className="absolute -bottom-12 left-1/2 h-24 w-24 -translate-x-1/2 rounded-full overflow-hidden bg-neutral-800 border-4 border-black flex items-center justify-center">
                  {profile?.avatar_url ? (
                    <img src={profile.avatar_url} alt={name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-white text-3xl font-bold">{name.replace('@', '').charAt(0).toUpperCase() || 'N'}</span>
                  )}
                </div>
              </div>
              <p className="text-white text-lg font-bold mb-4" dir="ltr">@{name}</p>
              {profile?.is_private && (
                <span className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-neutral-800 px-3 py-1 text-xs font-semibold text-white/80" dir="rtl">
                  <Lock className="w-3 h-3" /> حساب خاص
                </span>
              )}
              {blocked && (
                <span className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-red-900/40 px-3 py-1 text-xs font-semibold text-red-300" dir="rtl">
                  <Ban className="w-3 h-3" /> محظور
                </span>
              )}

              <div className="flex items-center justify-center gap-8 mb-5">
                {[
                  { label: 'متابَع', value: followingCount },
                  { label: 'متابِع', value: followers },
                  { label: 'إعجاب', value: totalLikes },
                ].map((s) => (
                  <div key={s.label} className="flex flex-col items-center">
                    <span className="text-white text-[17px] font-bold">{formatCount(s.value)}</span>
                    <span className="text-white/50 text-xs mt-0.5">{s.label}</span>
                  </div>
                ))}
              </div>

              {!isSelf && (
                <div className="flex items-center gap-2 w-full max-w-xs">
                  <button
                    onClick={toggleFollow}
                    disabled={followBusy}
                    className={`flex-1 py-2.5 rounded-md text-sm font-bold transition-all active:scale-95 disabled:opacity-60 ${
                      following ? 'bg-neutral-800 text-white' : 'bg-[#FE2C55] text-white hover:bg-[#e8264c]'
                    }`}
                  >
                    {following ? 'تتابعه' : 'متابعة'}
                  </button>
                  <button
                    onClick={handleMessage}
                    aria-label="مراسلة"
                    className="px-4 py-2.5 rounded-md bg-neutral-800 text-white text-sm font-bold flex items-center gap-1.5 hover:bg-neutral-700 active:scale-95 transition-all"
                  >
                    <MessageCircle className="w-4 h-4" />
                    رسالة
                  </button>
                </div>
              )}

              {profile?.bio && (
                <p className="text-white/80 text-sm leading-relaxed text-center mt-4 max-w-xs whitespace-pre-line">{profile.bio}</p>
              )}
            </div>

            <div className="border-t border-neutral-900 flex justify-center py-2.5">
              <span className="text-white text-xs font-bold border-b-2 border-white pb-2 px-6">الفيديوهات</span>
            </div>

            {videos.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-white/40">
                <Lock className="w-10 h-10 mb-3 opacity-40" />
                <p className="text-sm">لم ينشر أي فيديو بعد</p>
              </div>
            ) : privacyRestricted ? (
              <div className="flex flex-col items-center justify-center py-16 text-white/40">
                <Lock className="w-10 h-10 mb-3 opacity-40" />
                <p className="text-sm font-semibold">هذا الحساب خاص</p>
                <p className="text-xs mt-1">تابِع الحساب لمشاهدة فيديوهاته</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-[2px]">
                {videos.map((v) => {
                  const poster = v.poster_url || (v.video_url ? null : v.image_url);
                  return (
                    <button
                      key={v.id}
                      onClick={() => setOpenVideoId(v.id)}
                      className="relative aspect-[3/4] bg-neutral-900 overflow-hidden group"
                    >
                      {poster ? (
                        <img src={poster} alt={v.title} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      ) : v.video_url ? (
                        <video src={v.video_url} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                      ) : null}
                      <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 text-white text-[11px] font-semibold drop-shadow">
                        {v.video_url ? <Play className="w-3 h-3 fill-white" /> : <Heart className="w-3 h-3 fill-white" />}
                        {formatCount(v.video_url ? v.views_count : v.likes_count)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {openVideoId && !privacyRestricted && (
        <div className="absolute inset-0 z-50 bg-black">
          <VideoFeed
            videos={videos}
            focusVideoId={openVideoId}
            onOpenComments={onOpenComments}
            isGuest={isGuest}
            onGuestAction={onGuestAction}
          />
          <button
            onClick={() => setOpenVideoId(null)}
            aria-label="إغلاق"
            className="absolute top-4 left-4 z-[60] w-9 h-9 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center active:scale-90 transition-transform"
          >
            <X className="w-5 h-5 text-white" />
          </button>
        </div>
      )}
      {showBlockMenu && (
        <div className="absolute inset-0 z-[70] flex items-end bg-black/60 animate-fade-in" dir="rtl" onClick={() => setShowBlockMenu(false)}>
          <div className="w-full rounded-t-3xl bg-neutral-950 px-4 pt-4 pb-8 animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-white font-bold text-base">خيارات</h3>
              <button onClick={() => setShowBlockMenu(false)} className="w-8 h-8 rounded-full bg-neutral-900 flex items-center justify-center active:scale-90 transition-transform">
                <X className="w-4 h-4 text-white" />
              </button>
            </div>
            <button
              onClick={blocked ? handleUnblock : handleBlock}
              disabled={blockBusy}
              className={`w-full flex items-center gap-3 rounded-xl px-4 py-3.5 text-sm font-bold active:scale-[0.99] transition-transform disabled:opacity-50 ${blocked ? 'bg-neutral-900 text-white' : 'bg-red-900/30 text-red-400'}`}
            >
              {blocked ? <ShieldOff className="w-5 h-5" /> : <Ban className="w-5 h-5" />}
              {blockBusy ? '...' : blocked ? 'إلغاء الحظر' : 'حظر هذا الحساب'}
            </button>
            <p className="mt-3 text-xs text-white/40 leading-relaxed px-1">
              عند الحظر، لن يظهر لك محتوى هذا الحساب ولن يظهر لك محتواه في التوصيات.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ChevronLeft, MoreHorizontal, Play, Lock, Heart, Grid3x3, BarChart3,
  Trash2, X, Loader2, Camera, Check, VolumeX, Volume2,
  MessageCircle, Share2, Music, UserPlus, Bookmark,
  Eye, Menu, Settings, KeyRound, LogOut, Shield, ChevronRight, Users,
  Wallet as WalletIcon, Star, ImagePlus, Settings as SettingsIcon,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { NoorTokUser, Video } from '@/lib/types';
import { CommentsDrawer } from '@/components/CommentsDrawer';

export type ProfilePageProps = {
  onBack: () => void;
  onSignOut: () => void;
  onAdsAdmin: () => void;
  onWallet?: () => void;
  onFollowing?: () => void;
  onFollowers?: () => void;
  onRewards?: () => void;
  onRevenue?: () => void;
  onTerms?: () => void;
  onPrivacy?: () => void;
  onSettings?: () => void;
};

const defaultAvatar = 'https://images.pexels.com/photos/19399318/pexels-photo-19399318.jpeg?auto=compress&cs=tinysrgb&h=300&w=300';

type Tab = 'videos' | 'liked' | 'private';

function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

export function ProfilePage({ onBack, onSignOut, onAdsAdmin, onWallet, onFollowing, onFollowers, onRewards, onRevenue, onTerms, onPrivacy, onSettings }: ProfilePageProps) {
  const { session, profile, wallet } = useAuth();
  const [tab, setTab] = useState<Tab>('videos');
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [userVideos, setUserVideos] = useState<Video[]>([]);
  const [likedVideos, setLikedVideos] = useState<Video[]>([]);
  const [privateVideos, setPrivateVideos] = useState<Video[]>([]);
  const [followingCount, setFollowingCount] = useState(0);
  const [followersCount, setFollowersCount] = useState(0);
  const [totalLikes, setTotalLikes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [likedLoading, setLikedLoading] = useState(false);
  const [feedVideos, setFeedVideos] = useState<Video[] | null>(null);
  const [feedStartIndex, setFeedStartIndex] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<Video | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [editCover, setEditCover] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [showVisitors, setShowVisitors] = useState(false);
  const [visitors, setVisitors] = useState<{ id: string; visitor_name: string | null; visitor_id: string | null; created_at: string }[]>([]);
  const [loadingVisitors, setLoadingVisitors] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  type VisitorRow = { id: string; visitor_name: string | null; visitor_id: string | null; created_at: string };

  const userId = session?.user.id ?? '';
  const displayName = profile?.display_name ?? String(session?.user.user_metadata?.display_name ?? 'مستخدم');
  const phone = profile?.phone ?? String(session?.user.user_metadata?.phone ?? '');
  const avatarUrl = profile?.avatar_url ?? defaultAvatar;
  const userBio = profile?.bio ?? '';

  const loadProfileData = useCallback(async () => {
    if (!userId) return;
    setLoading(true);

    const [{ data: selfRow }, { data: vids }] = await Promise.all([
      supabase.from('noortok_users').select('cover_url').eq('user_id', userId).maybeSingle(),
      supabase
        .from('videos')
        .select('*')
        .or(`user_id.eq.${userId},creator.eq.@${displayName.replace(/\s+/g, '')}`)
        .order('created_at', { ascending: false }),
    ]);

    setCoverUrl((selfRow as { cover_url: string | null } | null)?.cover_url ?? null);
    setUserVideos((vids || []) as Video[]);

    const { count: fwing } = await supabase
      .from('follows')
      .select('*', { count: 'exact', head: true })
      .eq('follower_id', userId);

    setFollowingCount(fwing ?? 0);

    const { count: fwers } = await supabase
      .from('follows')
      .select('*', { count: 'exact', head: true })
      .eq('following_id', userId);

    setFollowersCount(fwers ?? 0);

    const likes = (vids || []).reduce((sum: number, v: Video) => sum + v.likes_count, 0);
    setTotalLikes(likes);

    setLoading(false);
  }, [userId, displayName]);

  useEffect(() => { loadProfileData(); }, [loadProfileData]);

  // Open edit / password modals when SettingsPage navigates here via custom events
  useEffect(() => {
    const openEdit = () => openEditModal();
    const openPwd = () => setShowChangePassword(true);
    window.addEventListener('noortok:open-edit-profile', openEdit);
    window.addEventListener('noortok:open-change-password', openPwd);
    return () => {
      window.removeEventListener('noortok:open-edit-profile', openEdit);
      window.removeEventListener('noortok:open-change-password', openPwd);
    };
  }, []);

  // Load liked videos when tab is selected
  const loadLikedVideos = useCallback(async () => {
    if (!userId) return;
    setLikedLoading(true);
    const { data: likes } = await supabase
      .from('likes')
      .select('video_id')
      .eq('user_identifier', userId);
    if (likes && likes.length > 0) {
      const ids = likes.map((l) => l.video_id);
      const { data: vids } = await supabase
        .from('videos')
        .select('*')
        .in('id', ids)
        .eq('status', 'approved')
        .order('created_at', { ascending: false });
      setLikedVideos((vids as Video[]) || []);
    } else {
      setLikedVideos([]);
    }
    setLikedLoading(false);
  }, [userId]);

  const loadPrivateVideos = useCallback(async () => {
    if (!userId) return;
    const { data: vids } = await supabase
      .from('videos')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'hidden')
      .order('created_at', { ascending: false });
    setPrivateVideos((vids as Video[]) || []);
  }, [userId]);

  useEffect(() => {
    if (tab === 'liked') loadLikedVideos();
    if (tab === 'private') loadPrivateVideos();
  }, [tab, loadLikedVideos, loadPrivateVideos]);

  const loadVisitors = useCallback(async () => {
    if (!userId) return;
    setLoadingVisitors(true);
    const { data } = await supabase
      .from('profile_visitors')
      .select('id, visitor_name, visitor_id, created_at')
      .eq('profile_owner_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    setVisitors((data as VisitorRow[]) || []);
    setLoadingVisitors(false);
  }, [userId]);

  const handle = displayName.startsWith('@') ? displayName : `@${displayName.replace(/\s+/g, '')}`;
  const bio = userBio || `Tchad • ${phone ? phone.replace('+235', '+235 ') : 'Abéché 📍'} • Contenu Halal`;

  const tabs: { key: Tab; label: string; icon: typeof Grid3x3 }[] = [
    { key: 'videos', label: 'Vidéos', icon: Grid3x3 },
    { key: 'liked', label: 'Liked', icon: Heart },
    { key: 'private', label: 'Privé', icon: Lock },
  ];

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error } = await supabase.from('videos').delete().eq('id', deleteTarget.id);
    if (!error) {
      setUserVideos((prev) => prev.filter((v) => v.id !== deleteTarget.id));
      setDeleteTarget(null);
    }
    setDeleting(false);
  };

  const openEditModal = () => {
    setEditName(displayName);
    setEditBio(userBio);
    setEditAvatar(avatarUrl === defaultAvatar ? '' : avatarUrl);
    setEditCover(coverUrl);
    setShowEditModal(true);
  };

  const handleSaveProfile = async () => {
    if (!editName.trim()) return;
    setSavingProfile(true);
    const { error } = await supabase
      .from('noortok_users')
      .update({
        display_name: editName.trim(),
        bio: editBio.trim() || null,
        avatar_url: editAvatar.trim() || null,
        cover_url: editCover,
      })
      .eq('user_id', userId);
    if (!error) {
      setCoverUrl(editCover);
      await loadProfileData();
      setShowEditModal(false);
    }
    setSavingProfile(false);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop() ?? 'jpg';
    const path = `avatars/${userId}-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('videos').upload(path, file, { contentType: file.type, cacheControl: '3600' });
    if (!upErr) {
      const { data } = supabase.storage.from('videos').getPublicUrl(path);
      setEditAvatar(data.publicUrl);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop() ?? 'jpg';
    const path = `covers/${userId}-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('videos').upload(path, file, { contentType: file.type, cacheControl: '3600' });
    if (!upErr) {
      const { data } = supabase.storage.from('videos').getPublicUrl(path);
      setEditCover(data.publicUrl);
    }
  };

  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-white text-black overflow-y-auto no-scrollbar" dir="ltr">
      <div className="mx-auto min-h-full w-full max-w-md">
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white/95 px-4 py-3 backdrop-blur-lg">
          <button onClick={onBack} className="active:scale-90 transition-transform">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h1 className="font-bold text-lg">{handle.replace('@', '')}</h1>
          <div className="flex items-center gap-3">
            <button
              onClick={() => { loadVisitors(); setShowVisitors(true); }}
              className="active:scale-90 transition-transform"
              aria-label="زوار الملف الشخصي"
            >
              <Eye className="h-6 w-6" />
            </button>
            <button
              onClick={() => (onSettings ? onSettings() : setShowSettings(true))}
              className="active:scale-90 transition-transform"
              aria-label="القائمة"
            >
              <Menu className="h-6 w-6" />
            </button>
          </div>
        </div>

        {/* Profile center */}
        <div className="flex flex-col items-center pb-4">
          <div className="relative w-full">
            {/* Cover / background — large, extends below the avatar */}
            {coverUrl ? (
              <img
                src={coverUrl}
                alt="arrière-plan"
                className="h-56 w-full rounded-b-3xl object-cover"
              />
            ) : (
              <div className="h-56 w-full rounded-b-3xl bg-gradient-to-br from-emerald-400 via-teal-500 to-emerald-700" />
            )}
            <div className="absolute inset-x-0 bottom-0 h-24 rounded-b-3xl bg-gradient-to-t from-black/60 to-transparent" />
            {/* Avatar sits inside the cover, bottom-left, name beside it */}
            <div className="absolute bottom-4 left-4 flex items-end gap-3">
              <img
                src={avatarUrl}
                alt="avatar"
                className="h-24 w-24 rounded-full object-cover ring-4 ring-white shadow-lg"
              />
            </div>
            <h2 className="absolute bottom-6 left-36 max-w-[55%] truncate text-xl font-bold text-white drop-shadow">{handle}</h2>
          </div>
          <p className="mt-3 w-full px-4 text-center text-sm text-gray-500" dir="rtl">{bio}</p>

          {/* Stats */}
          <div className="mt-5 flex items-center gap-6">
            <button onClick={() => onFollowing?.()} className="text-center active:scale-95 transition-transform">
              <p className="text-lg font-bold">{followingCount}</p>
              <p className="text-sm text-gray-500">Abonnements</p>
            </button>
            <div className="h-8 w-px bg-gray-200" />
            <button onClick={() => onFollowers?.()} className="text-center active:scale-95 transition-transform">
              <p className="text-lg font-bold">{followersCount}</p>
              <p className="text-sm text-gray-500">Abonnés</p>
            </button>
            <div className="h-8 w-px bg-gray-200" />
            <div className="text-center">
              <p className="text-lg font-bold">{formatCount(totalLikes)}</p>
              <p className="text-sm text-gray-500">J'aime</p>
            </div>
          </div>

          {/* Edit button */}
          <button
            onClick={openEditModal}
            className="mt-5 rounded-lg border border-gray-300 px-16 py-2 font-semibold text-sm transition-colors hover:bg-gray-50 active:scale-95 transition-transform"
          >
            Modifier le profil
          </button>

        </div>

        {/* Tabs */}
        <div className="flex border-y border-gray-100">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`relative flex flex-1 items-center justify-center gap-1.5 py-3 text-sm font-medium transition-colors ${
                  active ? 'text-black' : 'text-gray-400'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
                {active && <span className="absolute -bottom-px left-1/2 h-0.5 w-12 -translate-x-1/2 rounded-full bg-black" />}
              </button>
            );
          })}
        </div>

        {/* Video grid - real user videos */}
        {tab === 'videos' && (
          loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-8 h-8 border-2 border-gray-200 border-t-black rounded-full animate-spin" />
            </div>
          ) : userVideos.length > 0 ? (
            <div className="grid grid-cols-3 gap-0.5 p-0.5">
              {userVideos.map((v) => {
                const hasVideo = !!v.video_url;
                const posterSrc = v.poster_url || v.image_url;
                return (
                  <div
                    key={v.id}
                    className="relative aspect-[9/16] overflow-hidden bg-gray-200 cursor-pointer active:scale-95 transition-transform"
                    onClick={() => {
                      setFeedVideos(userVideos);
                      setFeedStartIndex(userVideos.indexOf(v));
                    }}
                  >
                    {hasVideo ? (
                      <video
                        src={v.video_url ?? undefined}
                        poster={posterSrc}
                        playsInline
                        muted
                        loop
                        preload="metadata"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <img src={v.image_url} alt={v.title} className="h-full w-full object-cover" loading="lazy" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
                    {/* View count overlay */}
                    <span className="absolute bottom-1 left-1 flex items-center gap-1 text-xs font-semibold text-white">
                      <Play className="h-3 w-3 fill-white" />
                      {formatCount(v.views_count)}
                    </span>
                    {/* Delete button */}
                    <button
                      onClick={(e) => { e.stopPropagation(); setDeleteTarget(v); }}
                      className="absolute top-1 right-1 w-7 h-7 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform"
                      aria-label="Options"
                    >
                      <MoreHorizontal className="h-4 w-4 text-white" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
              <Grid3x3 className="mb-3 h-10 w-10" />
              <p className="text-sm font-medium">Aucune vidéo pour le moment</p>
              <p className="text-xs mt-1">Utilisez le bouton + pour publier</p>
            </div>
          )
        )}

        {tab === 'liked' && (
          likedLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-8 h-8 border-2 border-gray-200 border-t-black rounded-full animate-spin" />
            </div>
          ) : likedVideos.length > 0 ? (
            <div className="grid grid-cols-3 gap-0.5 p-0.5">
              {likedVideos.map((v) => {
                const posterSrc = v.poster_url || v.image_url;
                return (
                  <div
                    key={v.id}
                    className="relative aspect-[9/16] overflow-hidden bg-gray-200 cursor-pointer active:scale-95 transition-transform"
                    onClick={() => {
                      setFeedVideos(likedVideos);
                      setFeedStartIndex(likedVideos.indexOf(v));
                    }}
                  >
                    {v.video_url ? (
                      <video src={v.video_url} poster={posterSrc} playsInline muted loop preload="metadata" className="h-full w-full object-cover" />
                    ) : (
                      <img src={v.image_url} alt={v.title} className="h-full w-full object-cover" loading="lazy" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
                    <span className="absolute bottom-1 left-1 flex items-center gap-1 text-xs font-semibold text-white">
                      <Play className="h-3 w-3 fill-white" />
                      {formatCount(v.views_count)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
              <Heart className="mb-3 h-10 w-10" />
              <p className="text-sm font-medium">لا توجد فيديوهات معجبة بعد</p>
              <p className="text-xs mt-1">أعجبك فيديو؟ اضغط على القلب وسيظهر هنا</p>
            </div>
          )
        )}

        {tab === 'private' && (
          privateVideos.length > 0 ? (
            <div className="grid grid-cols-3 gap-0.5 p-0.5">
              {privateVideos.map((v) => {
                const posterSrc = v.poster_url || v.image_url;
                return (
                  <div
                    key={v.id}
                    className="relative aspect-[9/16] overflow-hidden bg-gray-200 cursor-pointer active:scale-95 transition-transform opacity-60"
                    onClick={() => {
                      setFeedVideos(privateVideos);
                      setFeedStartIndex(privateVideos.indexOf(v));
                    }}
                  >
                    {v.video_url ? (
                      <video src={v.video_url} poster={posterSrc} playsInline muted loop preload="metadata" className="h-full w-full object-cover" />
                    ) : (
                      <img src={v.image_url} alt={v.title} className="h-full w-full object-cover" loading="lazy" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
                    <Lock className="absolute top-1 right-1 w-4 h-4 text-white/80" />
                    <span className="absolute bottom-1 left-1 flex items-center gap-1 text-xs font-semibold text-white">
                      <Play className="h-3 w-3 fill-white" />
                      {formatCount(v.views_count)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
              <Lock className="mb-3 h-10 w-10" />
              <p className="text-sm font-medium">لا توجد فيديوهات خاصة</p>
              <p className="text-xs mt-1">فيديوهاتك المخفية تظهر هنا</p>
            </div>
          )
        )}
      </div>

      {/* ─── Vertical swipe fullscreen video feed ─── */}
      {feedVideos && feedVideos.length > 0 && (
        <VerticalFeedOverlay
          videos={feedVideos}
          startIndex={feedStartIndex}
          onClose={() => setFeedVideos(null)}
          onDelete={(v) => {
            setFeedVideos(null);
            setDeleteTarget(v);
          }}
        />
      )}

      {/* ─── Delete confirmation modal ─── */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[11000] flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => setDeleteTarget(null)}>
          <div
            className="mx-6 w-full max-w-sm rounded-2xl bg-white dark:bg-neutral-900 p-6"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex flex-col items-center text-center mb-5">
              <div className="w-14 h-14 rounded-full bg-red-100 dark:bg-red-500/20 flex items-center justify-center mb-3">
                <Trash2 className="w-7 h-7 text-red-500" />
              </div>
              <h3 className="text-gray-900 dark:text-white text-lg font-bold mb-1">حذف الفيديو؟</h3>
              <p className="text-gray-500 dark:text-neutral-400 text-sm">سيتم حذف هذا الفيديو نهائياً من صفحتك ومن الصفحة الرئيسية. لا يمكن التراجع عن هذا الإجراء.</p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-3 rounded-xl bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-neutral-300 font-semibold text-sm hover:bg-gray-200 transition-colors"
              >
                إلغاء
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 py-3 rounded-xl bg-red-500 text-white font-semibold text-sm hover:bg-red-600 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {deleting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    جاري الحذف...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    حذف
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Edit profile modal ─── */}
      {showEditModal && (
        <div className="fixed inset-0 z-[11000] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => setShowEditModal(false)}>
          <div
            className="w-full sm:max-w-md bg-white dark:bg-neutral-900 rounded-t-3xl sm:rounded-3xl p-6"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-gray-900 dark:text-white text-lg font-bold">تعديل الملف الشخصي</h3>
              <button
                onClick={() => setShowEditModal(false)}
                className="w-8 h-8 rounded-full bg-gray-100 dark:bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform"
              >
                <X className="w-4 h-4 text-gray-500 dark:text-neutral-400" />
              </button>
            </div>

            {/* Cover picker */}
            <div className="mb-5">
              <label className="block text-xs font-semibold text-gray-500 dark:text-neutral-400 mb-1.5">صورة الخلفية</label>
              <div className="relative">
                {editCover ? (
                  <img src={editCover} alt="couverture" className="h-28 w-full rounded-xl object-cover" />
                ) : (
                  <div className="h-28 w-full rounded-xl bg-gradient-to-br from-emerald-400 via-teal-500 to-emerald-700 flex items-center justify-center">
                    <ImagePlus className="w-6 h-6 text-white/70" />
                  </div>
                )}
                <label className="absolute bottom-2 right-2 flex cursor-pointer items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm active:scale-95 transition-transform">
                  <Camera className="w-3.5 h-3.5" />
                  تغيير
                  <input type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} />
                </label>
                {editCover && (
                  <button
                    type="button"
                    onClick={() => setEditCover(null)}
                    className="absolute top-2 left-2 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center backdrop-blur-sm active:scale-90 transition-transform"
                  >
                    <X className="w-4 h-4 text-white" />
                  </button>
                )}
              </div>
              <p className="mt-1 text-[11px] text-gray-400">يمكنك تغييرها في أي وقت</p>
            </div>

            {/* Avatar picker */}
            <div className="flex flex-col items-center mb-5">
              <div className="relative">
                <img
                  src={editAvatar || defaultAvatar}
                  alt="avatar"
                  className="h-20 w-20 rounded-full object-cover ring-2 ring-gray-200 dark:ring-neutral-700"
                />
                <label className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#FE2C55] flex items-center justify-center cursor-pointer active:scale-90 transition-transform">
                  <Camera className="w-4 h-4 text-white" />
                  <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
                </label>
              </div>
              <p className="mt-2 text-xs text-gray-500 dark:text-neutral-400">تغيير الصورة الشخصية</p>
            </div>

            {/* Display name */}
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 dark:text-neutral-400 mb-1.5">اسم المستخدم</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={30}
                className="w-full bg-gray-100 dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#FE2C55]/50"
                dir="rtl"
              />
            </div>

            {/* Bio */}
            <div className="mb-5">
              <label className="block text-xs font-semibold text-gray-500 dark:text-neutral-400 mb-1.5">النبذة التعريفية</label>
              <textarea
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                maxLength={80}
                rows={3}
                placeholder="اكتب نبذة عنك..."
                className="w-full bg-gray-100 dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#FE2C55]/50 resize-none"
                dir="rtl"
              />
              <span className="text-[11px] text-gray-400 mt-1 block text-left">{editBio.length}/80</span>
            </div>

            <button
              onClick={handleSaveProfile}
              disabled={savingProfile || !editName.trim()}
              className="w-full py-3.5 rounded-full text-white font-black text-base active:scale-95 transition-transform disabled:opacity-50 flex items-center justify-center gap-2"
              style={{ backgroundColor: '#FE2C55' }}
            >
              {savingProfile ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  جاري الحفظ...
                </>
              ) : (
                <>
                  <Check className="w-5 h-5" />
                  حفظ
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ─── Profile visitors drawer ─── */}
      {showVisitors && (
        <div className="fixed inset-0 z-[10600] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowVisitors(false)}>
          <div
            className="w-full max-w-md bg-neutral-900 rounded-t-3xl flex flex-col"
            style={{ height: '60vh' }}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 shrink-0">
              <span className="w-5" />
              <h3 className="text-white font-bold text-base flex items-center gap-2">
                <Eye className="w-4 h-4" />
                زوار الملف الشخصي
              </h3>
              <button onClick={() => setShowVisitors(false)} className="text-white/60 hover:text-white transition-colors active:scale-90">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3 no-scrollbar">
              {loadingVisitors ? (
                <div className="flex items-center justify-center py-8">
                  <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                </div>
              ) : visitors.length === 0 ? (
                <div className="text-center py-16 text-white/40">
                  <Eye className="w-10 h-10 mx-auto mb-3 opacity-50" />
                  <p className="text-sm font-medium">لا يوجد زوار بعد</p>
                  <p className="text-xs mt-1.5">سيظهر هنا من زار صفحتك</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {visitors.map((v) => (
                    <div key={v.id} className="flex items-center gap-3 py-2">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-neutral-600 to-neutral-800 flex items-center justify-center shrink-0 text-white font-bold text-sm">
                        {v.visitor_name?.charAt(0) ?? '?'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm font-semibold truncate">{v.visitor_name || 'زائر'}</p>
                        <p className="text-white/40 text-[11px]">{timeAgoVisitor(v.created_at)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── Settings slide-out panel ─── */}
      {showSettings && (
        <div className="fixed inset-0 z-[10600] flex justify-end bg-black/60 backdrop-blur-sm" onClick={() => setShowSettings(false)}>
          <div
            className="w-full max-w-xs bg-neutral-900 h-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
            style={{ animation: 'slideInRight 0.25s ease-out' }}
          >
            <style>{`@keyframes slideInRight { from { transform: translateX(100%); } to { transform: translateX(0); } }`}</style>

            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 shrink-0">
              <button onClick={() => setShowSettings(false)} className="text-white/60 hover:text-white transition-colors active:scale-90">
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-white font-bold text-base flex items-center gap-2">
                <Settings className="w-4 h-4" />
                الإعدادات
              </h3>
              <span className="w-5" />
            </div>

            <div className="flex-1 overflow-y-auto py-2 no-scrollbar">
              {onWallet && (
                <button
                  onClick={() => { setShowSettings(false); onWallet(); }}
                  className="w-full flex items-center gap-3 px-5 py-4 text-sm font-bold transition-colors hover:bg-emerald-500/15 active:scale-[0.98] bg-emerald-500/10 border-l-2 border-emerald-500"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
                    <WalletIcon className="w-5 h-5 text-emerald-400" />
                  </div>
                  <div className="flex-1 text-right">
                    <span className="text-white block">المحفظة</span>
                    <span className="text-emerald-400 text-xs font-mono">{(wallet?.balance ?? 0).toLocaleString('fr-FR')} FCFA</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-white/30" />
                </button>
              )}
              <SettingsItem icon={SettingsIcon} label="الإعدادات والخصوصية" onClick={() => { setShowSettings(false); onSettings?.(); }} />
              <SettingsItem icon={Shield} label="الشروط والأحكام" onClick={() => { setShowSettings(false); onTerms?.(); }} />
              {onPrivacy && <SettingsItem icon={Shield} label="سياسة الخصوصية" onClick={() => { setShowSettings(false); onPrivacy?.(); }} />}

              <div className="my-3 h-px bg-neutral-800" />

              <SettingsItem
                icon={LogOut}
                label="تسجيل الخروج"
                danger
                onClick={onSignOut}
              />
            </div>

            <div className="px-5 py-4 border-t border-neutral-800 shrink-0">
              <p className="text-white/30 text-[11px] text-center">NoorTok v1.0 • محتوى حلال</p>
            </div>
          </div>
        </div>
      )}

      {/* ─── Change password modal ─── */}
      {showChangePassword && (
        <div className="fixed inset-0 z-[11000] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => setShowChangePassword(false)}>
          <div
            className="w-full sm:max-w-md bg-white dark:bg-neutral-900 rounded-t-3xl sm:rounded-3xl p-6"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-gray-900 dark:text-white text-lg font-bold">تغيير كلمة السر</h3>
              <button
                onClick={() => setShowChangePassword(false)}
                className="w-8 h-8 rounded-full bg-gray-100 dark:bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform"
              >
                <X className="w-4 h-4 text-gray-500 dark:text-neutral-400" />
              </button>
            </div>
            {passwordSuccess ? (
              <div className="text-center py-8">
                <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center">
                  <Check className="w-7 h-7 text-emerald-500" />
                </div>
                <p className="text-gray-900 dark:text-white font-bold">تم تغيير كلمة السر بنجاح</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 dark:text-neutral-400 mb-1.5">كلمة السر الجديدة</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => { setNewPassword(e.target.value); setPasswordError(''); }}
                    placeholder="6 أحرف على الأقل"
                    className="w-full bg-gray-100 dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#FE2C55]/50"
                    dir="ltr"
                  />
                </div>
                {passwordError && <p className="text-red-500 text-sm">{passwordError}</p>}
                <button
                  onClick={async () => {
                    if (newPassword.length < 6) { setPasswordError('كلمة السر يجب أن تكون 6 أحرف على الأقل'); return; }
                    setChangingPassword(true);
                    const { error } = await supabase.auth.updateUser({ password: newPassword });
                    setChangingPassword(false);
                    if (error) { setPasswordError('حدث خطأ. حاول مرة أخرى.'); return; }
                    setPasswordSuccess(true);
                    setNewPassword('');
                    setTimeout(() => { setShowChangePassword(false); setPasswordSuccess(false); }, 1500);
                  }}
                  disabled={changingPassword || newPassword.length < 6}
                  className="w-full py-3.5 rounded-full text-white font-black text-base active:scale-95 transition-transform disabled:opacity-50 flex items-center justify-center gap-2"
                  style={{ backgroundColor: '#FE2C55' }}
                >
                  {changingPassword ? <Loader2 className="w-5 h-5 animate-spin" /> : 'تغيير'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SettingsItem({ icon: Icon, label, onClick, danger }: { icon: typeof Settings; label: string; onClick?: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-3 px-5 py-3.5 text-sm font-medium transition-colors hover:bg-neutral-800 active:scale-[0.98]"
    >
      <Icon className={`w-5 h-5 ${danger ? 'text-red-500' : 'text-white/70'}`} />
      <span className={danger ? 'text-red-500' : 'text-white'}>{label}</span>
      <ChevronRight className={`w-4 h-4 mr-auto ${danger ? 'text-red-500/40' : 'text-white/30'}`} />
    </button>
  );
}

function timeAgoVisitor(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'الآن';
  const min = Math.floor(sec / 60);
  if (min < 60) return `قبل ${min} دقيقة`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `قبل ${hr} ساعة`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `قبل ${day} يوم`;
  const wk = Math.floor(day / 7);
  return `قبل ${wk} أسبوع`;
}

interface VerticalFeedOverlayProps {
  videos: Video[];
  startIndex: number;
  onClose: () => void;
  onDelete: (video: Video) => void;
}

function VerticalFeedOverlay({ videos, startIndex, onClose, onDelete }: VerticalFeedOverlayProps) {
  const { session, profile } = useAuth();
  const userId = session?.user.id ?? '';
  const containerRef = useRef<HTMLDivElement>(null);
  const [currentIndex, setCurrentIndex] = useState(startIndex);
  const [showMenu, setShowMenu] = useState(false);
  const [mutedStates, setMutedStates] = useState<boolean[]>(() => videos.map(() => false));
  const [pausedStates, setPausedStates] = useState<boolean[]>(() => videos.map(() => false));
  const [likedSet, setLikedSet] = useState<Set<string>>(new Set());
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(videos.map((v) => [v.id, v.likes_count]))
  );
  const [viewCounts, setViewCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(videos.map((v) => [v.id, v.views_count]))
  );
  const [sharedId, setSharedId] = useState<string | null>(null);
  const [commentsVideo, setCommentsVideo] = useState<Video | null>(null);
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set());
  const [followedBack, setFollowedBack] = useState<Record<string, boolean>>({});
  const [savedSet, setSavedSet] = useState<Set<string>>(new Set());
  const [saveCounts, setSaveCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(videos.map((v) => [v.id, v.saves_count ?? 0]))
  );
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(videos.map((v) => [v.id, v.comments_count]))
  );
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const viewedSet = useRef<Set<string>>(new Set());

  // Load initial following state
  useEffect(() => {
    if (!userId) return;
    const creatorUserIds = [...new Set(videos.map((v) => v.user_id).filter(Boolean))] as string[];
    if (creatorUserIds.length === 0) return;
    supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', userId)
      .in('following_id', creatorUserIds)
      .then(({ data }) => {
        if (data) {
          setFollowingSet(new Set(data.map((r) => r.following_id)));
          // Check which creators follow back
          const followedByCreators = data.map((r) => r.following_id);
          followedByCreators.forEach((creatorId) => {
            supabase
              .from('follows')
              .select('follower_id')
              .eq('following_id', userId)
              .eq('follower_id', creatorId)
              .maybeSingle()
              .then(({ data: back }) => {
                if (back) {
                  setFollowedBack((prev) => ({ ...prev, [creatorId]: true }));
                }
              });
          });
        }
      });
  }, [userId, videos]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const idx = Number((entry.target as HTMLElement).dataset.index);
          const el = videoRefs.current[idx];
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            if (!el) return;
            el.muted = mutedStates[idx];
            el.play().then(() => {
              setPausedStates((prev) => { const n = [...prev]; n[idx] = false; return n; });
            }).catch(() => {
              el.muted = true;
              el.play().then(() => {}).catch(() => {});
              setMutedStates((prev) => { const n = [...prev]; n[idx] = true; return n; });
            });
            setCurrentIndex(idx);
            // Increment view count once per video
            const video = videos[idx];
            if (video && !viewedSet.current.has(video.id)) {
              viewedSet.current.add(video.id);
              const newCount = (viewCounts[video.id] ?? video.views_count) + 1;
              setViewCounts((prev) => ({ ...prev, [video.id]: newCount }));
              supabase.rpc('increment_video_views', { p_video_id: video.id }).then(() => {});
            }
          } else {
            el?.pause();
          }
        });
      },
      { root: container, threshold: [0, 0.6, 1.0] },
    );
    container.querySelectorAll('[data-index]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos.length]);

  const togglePlay = (idx: number) => {
    const el = videoRefs.current[idx];
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setPausedStates((prev) => { const n = [...prev]; n[idx] = false; return n; })).catch(() => {});
    } else {
      el.pause();
      setPausedStates((prev) => { const n = [...prev]; n[idx] = true; return n; });
    }
  };

  const toggleMute = (idx: number) => {
    const el = videoRefs.current[idx];
    if (!el) return;
    el.muted = !el.muted;
    setMutedStates((prev) => { const n = [...prev]; n[idx] = el.muted; return n; });
  };

  const handleLike = async (video: Video) => {
    if (!userId) return;
    const wasLiked = likedSet.has(video.id);
    setLikedSet((prev) => { const n = new Set(prev); if (wasLiked) n.delete(video.id); else n.add(video.id); return n; });
    setLikeCounts((prev) => ({ ...prev, [video.id]: Math.max(0, (prev[video.id] ?? video.likes_count) + (wasLiked ? -1 : 1)) }));
    const { data, error } = await supabase.rpc('toggle_video_like', { p_video_id: video.id });
    if (error || !data?.success) {
      console.error('like toggle failed', error);
      setLikedSet((prev) => { const n = new Set(prev); if (wasLiked) n.add(video.id); else n.delete(video.id); return n; });
      setLikeCounts((prev) => ({ ...prev, [video.id]: Math.max(0, (prev[video.id] ?? video.likes_count) + (wasLiked ? 1 : -1)) }));
      return;
    }
    setLikedSet((prev) => { const n = new Set(prev); if (data.liked) n.add(video.id); else n.delete(video.id); return n; });
    if (typeof data.likes_count === 'number') setLikeCounts((prev) => ({ ...prev, [video.id]: data.likes_count }));
  };

  const handleShare = async (video: Video) => {
    const shareUrl = `${window.location.origin}/video/${video.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ url: shareUrl, title: video.title });
      } else {
        await navigator.clipboard?.writeText(shareUrl);
        setSharedId(video.id);
        setTimeout(() => setSharedId(null), 2000);
      }
    } catch { /* cancelled */ }
  };

  const handleFollow = (video: Video) => {
    if (!userId || !video.user_id || video.user_id === userId) return;
    const creatorId = video.user_id;
    if (followingSet.has(creatorId)) {
      // Unfollow
      setFollowingSet((prev) => { const n = new Set(prev); n.delete(creatorId); return n; });
      supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', creatorId).then(() => {});
    } else {
      // Follow
      setFollowingSet((prev) => new Set(prev).add(creatorId));
      supabase.from('follows').insert({ follower_id: userId, following_id: creatorId }).then(() => {});
    }
  };

  const handleSave = async (video: Video) => {
    if (!userId) return;
    const wasSaved = savedSet.has(video.id);
    setSavedSet((prev) => { const n = new Set(prev); if (wasSaved) n.delete(video.id); else n.add(video.id); return n; });
    setSaveCounts((prev) => ({ ...prev, [video.id]: Math.max(0, (prev[video.id] ?? video.saves_count ?? 0) + (wasSaved ? -1 : 1)) }));
    const { data, error } = await supabase.rpc('toggle_video_save', { p_video_id: video.id });
    if (error || !data?.success) {
      console.error('save toggle failed', error);
      setSavedSet((prev) => { const n = new Set(prev); if (wasSaved) n.add(video.id); else n.delete(video.id); return n; });
      setSaveCounts((prev) => ({ ...prev, [video.id]: Math.max(0, (prev[video.id] ?? video.saves_count ?? 0) + (wasSaved ? 1 : -1)) }));
      return;
    }
    setSavedSet((prev) => { const n = new Set(prev); if (data.saved) n.add(video.id); else n.delete(video.id); return n; });
    if (typeof data.saves_count === 'number') setSaveCounts((prev) => ({ ...prev, [video.id]: data.saves_count }));
  };

  const currentVideo = videos[currentIndex];

  return (
    <div className="fixed inset-0 z-[10500] bg-black" dir="ltr">
      <div
        ref={containerRef}
        className="h-full w-full overflow-y-auto snap-y snap-mandatory no-scrollbar"
      >
        {videos.map((video, idx) => {
          const hasVideo = !!video.video_url;
          const posterSrc = video.poster_url || video.image_url;
          const isLiked = likedSet.has(video.id);
          const isMuted = mutedStates[idx];
          const isPaused = pausedStates[idx];
          const creatorId = video.user_id;
          const isFollowing = creatorId ? followingSet.has(creatorId) : false;
          const isOwnVideo = creatorId === userId;
          const followedByCreator = creatorId ? followedBack[creatorId] : false;
          return (
            <div
              key={video.id}
              data-index={idx}
              className="relative h-full w-full snap-start snap-always overflow-hidden bg-black"
            >
              {hasVideo ? (
                <video
                  ref={(el) => { videoRefs.current[idx] = el; }}
                  src={video.video_url ?? undefined}
                  poster={posterSrc}
                  autoPlay={idx === startIndex}
                  muted={isMuted}
                  loop
                  playsInline
                  preload="metadata"
                  onClick={() => togglePlay(idx)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <img src={video.image_url} alt={video.title} className="h-full w-full object-cover" />
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/60 pointer-events-none" />

              {/* Pause icon flash */}
              {hasVideo && isPaused && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-5">
                  <div className="w-16 h-16 rounded-full bg-black/30 backdrop-blur-sm flex items-center justify-center">
                    <Play className="w-8 h-8 text-white fill-white ml-1" />
                  </div>
                </div>
              )}

              {/* Top bar */}
              <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-4 pt-6 pb-3">
                <button
                  onClick={onClose}
                  className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform"
                >
                  <X className="w-5 h-5 text-white" />
                </button>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => toggleMute(idx)}
                    className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform"
                  >
                    {isMuted ? <VolumeX className="w-5 h-5 text-white" /> : <Volume2 className="w-5 h-5 text-white" />}
                  </button>
                  <button
                    onClick={() => setShowMenu(!showMenu)}
                    className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform"
                  >
                    <MoreHorizontal className="w-5 h-5 text-white" />
                  </button>
                </div>
              </div>

              {/* Right engagement sidebar - TikTok order: Avatar, Like, Comments, Bookmark, Share */}
              <div className="absolute bottom-24 right-3 flex flex-col items-center gap-5 z-20">
                {/* Avatar + follow button - TikTok style */}
                {!isOwnVideo && creatorId && (
                  <div className="relative flex flex-col items-center gap-1 mb-2">
                    <div className="h-12 w-12 overflow-hidden rounded-full border-2 border-white bg-gradient-to-br from-[#FE2C55] to-[#25F4EE] p-0.5">
                      <div className="h-full w-full rounded-full bg-neutral-800 flex items-center justify-center overflow-hidden">
                        <UserPlus className="h-5 w-5 text-white" />
                      </div>
                    </div>
                    <button
                      onClick={() => handleFollow(video)}
                      className={`absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-6 h-6 rounded-full border-2 border-neutral-900 shadow-md flex items-center justify-center text-white font-black text-sm hover:scale-110 active:scale-95 transition-transform ${
                        isFollowing ? 'bg-neutral-600' : 'bg-[#FE2C55]'
                      }`}
                    >
                      {isFollowing ? '✓' : '+'}
                    </button>
                  </div>
                )}

                {/* Like */}
                <button
                  onClick={() => handleLike(video)}
                  className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
                >
                  <div className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center">
                    <Heart className={`w-7 h-7 transition-all ${isLiked ? 'fill-red-500 text-red-500 scale-110' : 'text-white'}`} />
                  </div>
                  <span className="text-white text-xs font-semibold">{formatCount(likeCounts[video.id] ?? video.likes_count)}</span>
                </button>

                {/* Comments */}
                <button
                  onClick={() => setCommentsVideo(video)}
                  className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
                >
                  <div className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center">
                    <MessageCircle className="w-7 h-7 text-white" />
                  </div>
                  <span className="text-white text-xs font-semibold">{formatCount(commentCounts[video.id] ?? video.comments_count)}</span>
                </button>

                {/* Bookmark / Save */}
                <button
                  onClick={() => handleSave(video)}
                  className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
                >
                  <div className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center">
                    <Bookmark
                      className={`w-7 h-7 transition-all ${savedSet.has(video.id) ? 'fill-yellow-400 text-yellow-400 scale-110' : 'text-white'}`}
                    />
                  </div>
                  <span className="text-white text-xs font-semibold">{formatCount(saveCounts[video.id] ?? video.saves_count ?? 0)}</span>
                </button>

                {/* Share */}
                <button
                  onClick={() => handleShare(video)}
                  className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
                >
                  <div className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center">
                    {sharedId === video.id ? <Check className="w-7 h-7 text-emerald-400" /> : <Share2 className="w-7 h-7 text-white" />}
                  </div>
                  <span className="text-white text-xs font-semibold">{sharedId === video.id ? 'تم النسخ' : 'Partager'}</span>
                </button>
              </div>

              {/* Bottom info */}
              <div className="absolute bottom-20 left-0 right-16 px-4 z-10">
                <p className="text-white font-bold text-[16px] mb-1">{video.creator || '@noortok'}</p>
                <p className="text-white/90 text-sm mb-2 leading-relaxed">{video.title}</p>
                {/* Follow button row */}
                {!isOwnVideo && creatorId && (
                  <button
                    onClick={() => handleFollow(video)}
                    className={`mb-2 rounded-md px-4 py-1 text-xs font-bold transition-all active:scale-95 ${
                      isFollowing
                        ? 'bg-white/15 text-white'
                        : followedByCreator
                          ? 'bg-[#FE2C55] text-white'
                          : 'bg-[#FE2C55] text-white'
                    }`}
                  >
                    {isFollowing
                      ? (followedByCreator ? 'Abonné(e) mutuel' : 'Abonné(e)')
                      : (followedByCreator ? 'S\'abonner en retour' : 'Suivre')
                    }
                  </button>
                )}
                <div className="flex items-center gap-3 text-white/80 text-xs">
                  <span className="flex items-center gap-1">
                    <Play className="w-3 h-3 fill-white" />
                    {formatCount(viewCounts[video.id] ?? video.views_count)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Heart className="w-3 h-3" />
                    {formatCount(likeCounts[video.id] ?? video.likes_count)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Music className="w-3 h-3" />
                    <span>Son original - {video.creator || 'NoorTok'}</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Options menu */}
      {showMenu && currentVideo && (
        <div className="absolute top-16 right-4 z-20 rounded-xl bg-neutral-900/95 backdrop-blur-lg border border-neutral-700 overflow-hidden">
          <button
            onClick={() => { setShowMenu(false); onDelete(currentVideo); }}
            className="flex items-center gap-3 px-5 py-3 text-white text-sm font-medium hover:bg-neutral-800 transition-colors w-full"
          >
            <Trash2 className="w-4 h-4 text-red-400" />
            <span>حذف الفيديو</span>
          </button>
        </div>
      )}

      {/* Comments drawer */}
      <CommentsDrawer
        video={commentsVideo}
        onClose={() => setCommentsVideo(null)}
        isGuest={!session}
        authorName={profile?.display_name ?? ''}
        userId={userId}
        onCommentAdded={(videoId, newCount) => {
          setCommentCounts((prev) => ({ ...prev, [videoId]: newCount }));
        }}
      />
    </div>
  );
}

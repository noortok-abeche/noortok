import { useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft, Search, UserMinus, Bell, BellOff, Users, UserCheck,
  Check, X, Loader2, BookOpen, Mic, Users2, MoreHorizontal,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import {
  getFollowingList, getFollowersList, followUser, unfollowUser, setFollowCategory,
  getFollowNotifications, markNotificationRead, markAllNotificationsRead,
  subscribeToFollowChanges, getFollowCounts, syncFollowQueue,
  type FollowingEntry, type FollowerEntry, type FollowNotification, type FollowCategory,
  CATEGORIES, CATEGORY_LABELS_AR,
} from '@/lib/follow';

const defaultAvatar = 'https://images.pexels.com/photos/19399318/pexels-photo-19399318.jpeg?auto=compress&cs=tinysrgb&h=300&w=300';

type Tab = 'following' | 'followers' | 'notifications';

interface FollowingPageProps {
  onBack: () => void;
  onOpenProfile: (userId: string) => void;
}

export function FollowingPage({ onBack, onOpenProfile }: FollowingPageProps) {
  const { session } = useAuth();
  const userId = session?.user.id ?? '';

  const [tab, setTab] = useState<Tab>('following');
  const [following, setFollowing] = useState<FollowingEntry[]>([]);
  const [followers, setFollowers] = useState<FollowerEntry[]>([]);
  const [notifications, setNotifications] = useState<FollowNotification[]>([]);
  const [followingCount, setFollowingCount] = useState(0);
  const [followersCount, setFollowersCount] = useState(0);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<FollowCategory | 'All'>('All');
  const [loading, setLoading] = useState(true);
  const [unfollowing, setUnfollowing] = useState<string | null>(null);
  const [categoryMenu, setCategoryMenu] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    const [list, followerList, counts, notifs] = await Promise.all([
      getFollowingList(userId),
      getFollowersList(userId),
      getFollowCounts(userId),
      getFollowNotifications(userId),
    ]);
    setFollowing(list);
    setFollowers(followerList);
    setFollowingCount(counts.following);
    setFollowersCount(counts.followers);
    setNotifications(notifs);
    setLoading(false);
  }, [userId]);

  useEffect(() => { loadData(); }, [loadData]);

  // Realtime: refresh counts when follow state changes
  useEffect(() => {
    if (!userId) return;
    const unsub = subscribeToFollowChanges(userId, () => {
      getFollowCounts(userId).then((c) => {
        setFollowingCount(c.following);
        setFollowersCount(c.followers);
      });
    });
    return unsub;
  }, [userId]);

  // Sync offline queue on mount
  useEffect(() => {
    if (!userId) return;
    syncFollowQueue(userId).then(() => loadData());
  }, [userId, loadData]);

  const handleUnfollow = async (targetId: string) => {
    setUnfollowing(targetId);
    await unfollowUser(userId, targetId);
    setFollowing((prev) => prev.filter((f) => f.following_id !== targetId));
    setFollowers((prev) => prev.map((f) => f.follower_id === targetId ? { ...f, mutual: false } : f));
    setFollowingCount((prev) => Math.max(0, prev - 1));
    setUnfollowing(null);
  };

  const handleSetCategory = async (targetId: string, category: FollowCategory) => {
    setCategoryMenu(null);
    setFollowing((prev) => prev.map((f) => f.following_id === targetId ? { ...f, category } : f));
    await setFollowCategory(userId, targetId, category);
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await markAllNotificationsRead(userId);
  };

  const handleNotificationClick = async (notif: FollowNotification) => {
    if (!notif.read) {
      setNotifications((prev) => prev.map((n) => n.id === notif.id ? { ...n, read: true } : n));
      await markNotificationRead(notif.id);
    }
    window.history.pushState({}, '', `/video/${notif.video_id}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const filtered = following.filter((f) => {
    const matchesSearch = f.display_name.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = activeCategory === 'All' || f.category === activeCategory;
    return matchesSearch && matchesCategory;
  });

  const categoryIcon = (cat: string) => {
    switch (cat) {
      case 'Islamic Scholars': return BookOpen;
      case 'Quran Reciters': return Mic;
      case 'Friends': return Users2;
      default: return MoreHorizontal;
    }
  };

  const timeAgo = (dateStr: string | null): string => {
    if (!dateStr) return 'لا جديد';
    const diff = Date.now() - new Date(dateStr).getTime();
    const hr = Math.floor(diff / 3600000);
    if (hr < 1) return 'قبل قليل';
    if (hr < 24) return `قبل ${hr} ساعة`;
    const day = Math.floor(hr / 24);
    if (day < 7) return `قبل ${day} يوم`;
    const wk = Math.floor(day / 7);
    return `قبل ${wk} أسبوع`;
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-white text-black overflow-y-auto no-scrollbar" dir="rtl">
      <div className="mx-auto min-h-full w-full max-w-md">
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white/95 px-4 py-3 backdrop-blur-lg">
          <button onClick={onBack} className="active:scale-90 transition-transform">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h1 className="font-bold text-lg">المتابعة عن بعد</h1>
          <span className="w-6" />
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-100">
          {([
            { key: 'following' as Tab, label: 'أتابعهم', icon: Users, count: followingCount },
            { key: 'followers' as Tab, label: 'يتابعونني', icon: UserCheck, count: followersCount },
            { key: 'notifications' as Tab, label: 'إشعارات', icon: Bell, count: unreadCount },
          ]).map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`relative flex flex-1 items-center justify-center gap-1.5 py-3 text-sm font-medium transition-colors ${active ? 'text-black' : 'text-gray-400'}`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
                {t.count > 0 && (
                  <span className={`text-[10px] font-bold rounded-full px-1.5 py-0.5 ${active ? 'bg-[#FE2C55] text-white' : 'bg-gray-200 text-gray-600'}`}>
                    {t.count}
                  </span>
                )}
                {active && <span className="absolute -bottom-px left-1/2 h-0.5 w-12 -translate-x-1/2 rounded-full bg-black" />}
              </button>
            );
          })}
        </div>

        {/* Following tab */}
        {tab === 'following' && (
          <>
            {/* Search */}
            <div className="px-4 py-3">
              <div className="relative">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث في قائمة المتابعة..."
                  className="w-full bg-gray-100 rounded-xl pr-10 pl-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#FE2C55]/30"
                  dir="rtl"
                />
              </div>
            </div>

            {/* Category filter */}
            <div className="flex gap-2 px-4 pb-3 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setActiveCategory('All')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${activeCategory === 'All' ? 'bg-black text-white' : 'bg-gray-100 text-gray-600'}`}
              >
                الكل
              </button>
              {CATEGORIES.map((cat) => {
                const Icon = categoryIcon(cat);
                const active = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${active ? 'bg-black text-white' : 'bg-gray-100 text-gray-600'}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {CATEGORY_LABELS_AR[cat]}
                  </button>
                );
              })}
            </div>

            {/* Following list */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="w-8 h-8 border-2 border-gray-200 border-t-black rounded-full animate-spin" />
              </div>
            ) : filtered.length > 0 ? (
              <div className="divide-y divide-gray-50">
                {filtered.map((entry) => (
                  <div key={entry.following_id} className="flex items-center gap-3 px-4 py-3">
                    <button
                      onClick={() => onOpenProfile(entry.following_id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-right"
                    >
                      <img
                        src={entry.avatar_url ?? defaultAvatar}
                        alt={entry.display_name}
                        className="h-11 w-11 rounded-full object-cover bg-gray-200 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span className="font-semibold text-sm truncate">{entry.display_name}</span>
                          {entry.mutual && (
                            <span className="flex items-center gap-0.5 text-[10px] text-emerald-600 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded-full shrink-0">
                              <Check className="h-2.5 w-2.5" />
                              أصدقاء
                            </span>
                          )}
                        </span>
                        <span className="block text-xs text-gray-400 truncate">
                          {CATEGORY_LABELS_AR[entry.category as FollowCategory] ?? entry.category} • آخر فيديو: {timeAgo(entry.last_video_at)}
                        </span>
                      </span>
                    </button>

                    {/* Category menu */}
                    <div className="relative">
                      <button
                        onClick={() => setCategoryMenu(categoryMenu === entry.following_id ? null : entry.following_id)}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 active:scale-90 transition-transform"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                      {categoryMenu === entry.following_id && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setCategoryMenu(null)} />
                          <div className="absolute left-0 top-9 z-20 bg-white rounded-xl shadow-lg border border-gray-100 py-1 min-w-[160px]">
                            <p className="px-3 py-1.5 text-[10px] font-bold text-gray-400">تصنيف</p>
                            {CATEGORIES.map((cat) => (
                              <button
                                key={cat}
                                onClick={() => handleSetCategory(entry.following_id, cat)}
                                className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium hover:bg-gray-50 transition-colors ${entry.category === cat ? 'text-[#FE2C55]' : 'text-gray-700'}`}
                              >
                                {entry.category === cat && <Check className="h-3 w-3" />}
                                {CATEGORY_LABELS_AR[cat]}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Unfollow */}
                    <button
                      onClick={() => handleUnfollow(entry.following_id)}
                      disabled={unfollowing === entry.following_id}
                      className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-red-50 hover:text-red-500 active:scale-90 transition-all disabled:opacity-50"
                    >
                      {unfollowing === entry.following_id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <UserMinus className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                <Users className="mb-3 h-10 w-10" />
                <p className="text-sm font-medium">{search ? 'لا نتائج' : 'لا تتابع أحداً بعد'}</p>
                <p className="text-xs mt-1">تصفح الفيديوهات وابدأ بالمتابعة</p>
              </div>
            )}
          </>
        )}

        {/* Followers tab */}
        {tab === 'followers' && (
          <div>
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="w-8 h-8 border-2 border-gray-200 border-t-black rounded-full animate-spin" />
              </div>
            ) : followers.length > 0 ? (
              <div className="divide-y divide-gray-50">
                {followers.map((entry) => (
                  <div key={entry.follower_id} className="flex items-center gap-3 px-4 py-3">
                    <button
                      onClick={() => onOpenProfile(entry.follower_id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-right"
                    >
                      <img
                        src={entry.avatar_url ?? defaultAvatar}
                        alt={entry.display_name}
                        className="h-11 w-11 rounded-full object-cover bg-gray-200 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span className="font-semibold text-sm truncate">{entry.display_name}</span>
                          {entry.mutual && (
                            <span className="flex items-center gap-0.5 text-[10px] text-emerald-600 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded-full shrink-0">
                              <Check className="h-2.5 w-2.5" />
                              أصدقاء
                            </span>
                          )}
                        </span>
                        <span className="block text-xs text-gray-400 truncate">يتابعك</span>
                      </span>
                    </button>
                    <button
                      onClick={async () => {
                        if (unfollowing === entry.follower_id) return;
                        setUnfollowing(entry.follower_id);
                        const ok = entry.mutual
                          ? await unfollowUser(userId, entry.follower_id)
                          : await followUser(userId, entry.follower_id);
                        if (ok) {
                          setFollowers((prev) => prev.map((f) => f.follower_id === entry.follower_id ? { ...f, mutual: !f.mutual } : f));
                          setFollowingCount((count) => Math.max(0, count + (entry.mutual ? -1 : 1)));
                        }
                        setUnfollowing(null);
                      }}
                      disabled={unfollowing === entry.follower_id}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold active:scale-95 transition-all disabled:opacity-50 ${entry.mutual ? 'bg-gray-100 text-gray-600' : 'bg-[#FE2C55] text-white'}`}
                    >
                      {unfollowing === entry.follower_id ? <Loader2 className="h-4 w-4 animate-spin" /> : entry.mutual ? 'إزالة' : 'متابعة'}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                <UserCheck className="mb-3 h-10 w-10" />
                <p className="text-sm font-medium">لا يوجد متابعون بعد</p>
              </div>
            )}
          </div>
        )}

        {/* Notifications tab */}
        {tab === 'notifications' && (
          <>
            {unreadCount > 0 && (
              <div className="px-4 py-2 border-b border-gray-50">
                <button
                  onClick={handleMarkAllRead}
                  className="text-xs font-semibold text-[#FE2C55] active:scale-95 transition-transform"
                >
                  تعليم الكل كمقروء
                </button>
              </div>
            )}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="w-8 h-8 border-2 border-gray-200 border-t-black rounded-full animate-spin" />
              </div>
            ) : notifications.length > 0 ? (
              <div className="divide-y divide-gray-50">
                {notifications.map((notif) => (
                  <button
                    key={notif.id}
                    onClick={() => handleNotificationClick(notif)}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-right transition-colors hover:bg-gray-50 ${!notif.read ? 'bg-[#FE2C55]/5' : ''}`}
                  >
                    <div className="relative shrink-0">
                      <div className="w-11 h-11 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-white font-bold text-sm">
                        {notif.creator_name.charAt(0)}
                      </div>
                      {!notif.read && (
                        <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#FE2C55] border-2 border-white" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold">
                        <span className="text-black">{notif.creator_name}</span>
                        <span className="text-gray-500 font-normal"> نشر فيديو جديد</span>
                      </p>
                      <p className="text-xs text-gray-400 truncate mt-0.5">{notif.video_title}</p>
                      <p className="text-[10px] text-gray-300 mt-0.5">{timeAgo(notif.created_at)}</p>
                    </div>
                    {notif.read ? (
                      <BellOff className="h-4 w-4 text-gray-300 shrink-0" />
                    ) : (
                      <Bell className="h-4 w-4 text-[#FE2C55] shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                <Bell className="mb-3 h-10 w-10" />
                <p className="text-sm font-medium">لا توجد إشعارات</p>
                <p className="text-xs mt-1">عند نشر من تتابعهم فيديو جديد، يظهر هنا</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

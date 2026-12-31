import { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Bell, Heart, MessageCircle, UserPlus, Video as VideoIcon, CheckCheck, Trash2, Wallet, ArrowUpCircle, XCircle, ShieldAlert, Ban, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { getFollowNotifications, markAllNotificationsRead, markNotificationRead, type FollowNotification } from '@/lib/follow';
import type { Video } from '@/lib/types';
import type { ChatPartner } from '@/lib/messages';
import { MessagesInbox } from '@/components/MessagesInbox';
import { StoriesBar } from '@/components/StoriesBar';
import { loadSettings } from '@/components/SettingsPage';

interface NotificationsPageProps {
  onBack: () => void;
  onOpenVideo: (video: Video) => void;
  chatWith?: ChatPartner | null;
  onChatWithHandled?: () => void;
  onAddStory: () => void;
}

interface GeneralNotification {
  id: string;
  actor_id: string | null;
  type: string;
  video_id: string | null;
  text: string | null;
  read: boolean;
  created_at: string;
  actor_name?: string;
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'الآن';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} د`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} س`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} ي`;
  const wk = Math.floor(day / 7);
  return `${wk} أ`;
}

function NotifIcon({ type }: { type: string }) {
  switch (type) {
    case 'like':
      return <Heart className="w-4 h-4 fill-red-500 text-red-500" />;
    case 'comment':
      return <MessageCircle className="w-4 h-4 text-blue-400" />;
    case 'follow':
      return <UserPlus className="w-4 h-4 text-emerald-400" />;
    case 'video':
      return <VideoIcon className="w-4 h-4 text-sky-400" />;
    case 'topup_approved':
      return <Wallet className="w-4 h-4 text-emerald-400" />;
    case 'withdrawal_approved':
      return <ArrowUpCircle className="w-4 h-4 text-emerald-400" />;
    case 'topup_rejected':
    case 'withdrawal_rejected':
      return <XCircle className="w-4 h-4 text-red-400" />;
    case 'video_hidden':
      return <ShieldAlert className="w-4 h-4 text-amber-400" />;
    case 'account_banned':
      return <Ban className="w-4 h-4 text-red-400" />;
    case 'account_unbanned':
      return <ShieldCheck className="w-4 h-4 text-emerald-400" />;
    default:
      return <Bell className="w-4 h-4 text-yellow-400" />;
  }
}

export function NotificationsPage({ onBack, onOpenVideo, chatWith, onChatWithHandled, onAddStory }: NotificationsPageProps) {
  const { session, profile } = useAuth();
  const userId = session?.user.id ?? '';
  const [tab, setTab] = useState<'messages' | 'all' | 'follow'>('messages');
  const [general, setGeneral] = useState<GeneralNotification[]>([]);
  const [followNotifs, setFollowNotifs] = useState<FollowNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const loadGeneral = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase
      .from('notifications')
      .select('id, actor_id, type, video_id, text, read, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    const prefs = loadSettings();
    const allowed: Record<string, boolean> = {
      like: prefs.notifLikes,
      comment: prefs.notifComments,
      follow: prefs.notifFollows,
      message: prefs.notifMessages,
    };

    if (data && data.length > 0) {
      const visible = (data as GeneralNotification[]).filter((n) => allowed[n.type] !== false);
      const actorIds = [...new Set(visible.map((n) => n.actor_id).filter(Boolean))] as string[];
      let actorMap = new Map<string, string>();
      if (actorIds.length > 0) {
        const { data: profiles } = await supabase
          .from('public_profiles')
          .select('user_id, display_name')
          .in('user_id', actorIds);
        (profiles || []).forEach((p: { user_id: string; display_name: string }) => {
          actorMap.set(p.user_id, p.display_name);
        });
      }
      setGeneral(visible.map((n) => ({
        ...n,
        actor_name: n.actor_id ? actorMap.get(n.actor_id) ?? 'مستخدم' : undefined,
      })));
    } else {
      setGeneral([]);
    }
  }, [userId]);

  const loadFollow = useCallback(async () => {
    if (!userId) return;
    const notifs = await getFollowNotifications(userId);
    setFollowNotifs(notifs);
  }, [userId]);

  useEffect(() => {
    Promise.all([loadGeneral(), loadFollow()]).then(() => setLoading(false));
  }, [loadGeneral, loadFollow]);

  const handleMarkAllRead = async () => {
    if (tab === 'all') {
      await supabase.from('notifications').update({ read: true }).eq('user_id', userId).eq('read', false);
      setGeneral((prev) => prev.map((n) => ({ ...n, read: true })));
    } else {
      await markAllNotificationsRead(userId);
      setFollowNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
    }
  };

  const handleDeleteNotif = async (id: string) => {
    await supabase.from('notifications').delete().eq('id', id);
    setGeneral((prev) => prev.filter((n) => n.id !== id));
  };

  const handleFollowNotifClick = async (notif: FollowNotification) => {
    if (!notif.read) {
      await markNotificationRead(notif.id);
    }
    const { data } = await supabase.from('videos').select('*').eq('id', notif.video_id).maybeSingle();
    if (data) onOpenVideo(data as Video);
  };

  const handleGeneralNotifClick = async (notif: GeneralNotification) => {
    if (!notif.read) {
      await supabase.from('notifications').update({ read: true }).eq('id', notif.id);
      setGeneral((prev) => prev.map((n) => n.id === notif.id ? { ...n, read: true } : n));
    }
    if (notif.video_id) {
      const { data } = await supabase.from('videos').select('*').eq('id', notif.video_id).maybeSingle();
      if (data) onOpenVideo(data as Video);
    }
  };

  const unreadCount = tab === 'messages' ? 0 : tab === 'all'
    ? general.filter((n) => !n.read).length
    : followNotifs.filter((n) => !n.read).length;

  return (
    <div className="absolute inset-0 bg-neutral-950 flex flex-col" dir="rtl">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 pt-5 pb-3 border-b border-neutral-800 shrink-0">
        <button
          onClick={onBack}
          className="w-9 h-9 rounded-full bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform"
        >
          <ArrowLeft className="w-5 h-5 text-white" />
        </button>
        <h1 className="text-white text-lg font-bold flex-1">الوارد</h1>
        {unreadCount > 0 && (
          <button
            onClick={handleMarkAllRead}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-neutral-800 text-white/80 text-xs font-medium active:scale-90 transition-transform"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            تعليم الكل
          </button>
        )}
      </div>

      {userId && (
        <StoriesBar
          me={{ user_id: userId, display_name: profile?.display_name ?? 'أنا', avatar_url: profile?.avatar_url ?? null }}
          onAddStory={onAddStory}
        />
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-neutral-800 shrink-0">
        <button
          onClick={() => setTab('messages')}
          className={`px-4 py-2 rounded-full text-sm font-bold transition-all ${
            tab === 'messages' ? 'bg-white text-black' : 'bg-neutral-800 text-white/60'
          }`}
        >
          الرسائل
        </button>
        <button
          onClick={() => setTab('all')}
          className={`px-4 py-2 rounded-full text-sm font-bold transition-all ${
            tab === 'all' ? 'bg-white text-black' : 'bg-neutral-800 text-white/60'
          }`}
        >
          <span className="relative">
            الكل
            {general.some((n) => !n.read) && (
              <span className="absolute -top-1 -left-2.5 w-2 h-2 rounded-full bg-[#FE2C55]" />
            )}
          </span>
        </button>
        <button
          onClick={() => setTab('follow')}
          className={`px-4 py-2 rounded-full text-sm font-bold transition-all ${
            tab === 'follow' ? 'bg-white text-black' : 'bg-neutral-800 text-white/60'
          }`}
        >
          المتابعة
        </button>
      </div>

      {tab === 'messages' ? (
        <MessagesInbox me={userId} initialPartner={chatWith} onInitialPartnerHandled={onChatWithHandled} />
      ) : (
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
          </div>
        ) : tab === 'all' ? (
          general.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-white/40">
              <Bell className="w-12 h-12 mb-4 opacity-30" />
              <p className="text-sm">لا توجد إشعارات</p>
            </div>
          ) : (
            <div className="divide-y divide-neutral-900">
              {general.map((notif) => (
                <div
                  key={notif.id}
                  className={`flex items-start gap-3 px-4 py-3.5 ${!notif.read ? 'bg-white/[0.03]' : ''}`}
                >
                  <button
                    onClick={() => handleGeneralNotifClick(notif)}
                    className="flex items-start gap-3 flex-1 min-w-0 text-right"
                  >
                    {/* Icon */}
                    <div className="w-10 h-10 rounded-full bg-neutral-800 flex items-center justify-center shrink-0">
                      <NotifIcon type={notif.type} />
                    </div>
                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm leading-relaxed">
                        {notif.actor_name && <span className="font-bold">{notif.actor_name} </span>}
                        {notif.text || (
                          notif.type === 'like' ? 'أعجب بفيديوك' :
                          notif.type === 'comment' ? 'علّق على فيديوك' :
                          notif.type === 'follow' ? 'بدأ بمتابعتك' :
                          notif.type === 'video' ? 'نشر فيديو جديد' :
                          'إشعار'
                        )}
                      </p>
                      <span className="text-white/40 text-xs mt-0.5 block">{timeAgo(notif.created_at)}</span>
                    </div>
                  </button>
                  {/* Unread dot */}
                  {!notif.read && (
                    <div className="w-2 h-2 rounded-full bg-[#FE2C55] mt-2 shrink-0" />
                  )}
                  {/* Delete */}
                  <button
                    onClick={() => handleDeleteNotif(notif.id)}
                    className="shrink-0 p-1"
                  >
                    <Trash2 className="w-4 h-4 text-white/30" />
                  </button>
                </div>
              ))}
            </div>
          )
        ) : (
          followNotifs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-white/40">
              <VideoIcon className="w-12 h-12 mb-4 opacity-30" />
              <p className="text-sm">لا توجد إشعارات متابعة</p>
            </div>
          ) : (
            <div className="divide-y divide-neutral-900">
              {followNotifs.map((notif) => (
                <button
                  key={notif.id}
                  onClick={() => handleFollowNotifClick(notif)}
                  className={`flex items-start gap-3 px-4 py-3.5 w-full text-right ${!notif.read ? 'bg-white/[0.03]' : ''}`}
                >
                  <div className="w-10 h-10 rounded-full bg-neutral-800 flex items-center justify-center shrink-0">
                    <VideoIcon className="w-4 h-4 text-purple-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm leading-relaxed">
                      <span className="font-bold">{notif.creator_name}</span>
                      {' نشر فيديو جديد'}
                    </p>
                    <p className="text-white/60 text-xs mt-0.5 truncate">{notif.video_title}</p>
                    <span className="text-white/40 text-xs mt-0.5 block">{timeAgo(notif.created_at)}</span>
                  </div>
                  {!notif.read && (
                    <div className="w-2 h-2 rounded-full bg-[#FE2C55] mt-2 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )
        )}
      </div>
      )}
    </div>
  );
}

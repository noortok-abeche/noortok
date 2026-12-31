import { useEffect, useState, useCallback } from 'react';
import { PenSquare, MessageCircle, Search, X, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  listConversations, getOrCreateConversation, searchUsers,
  type Conversation, type ChatPartner,
} from '@/lib/messages';
import { ChatScreen, Avatar } from '@/components/ChatScreen';

interface MessagesInboxProps {
  me: string;
  initialPartner?: ChatPartner | null;
  onInitialPartnerHandled?: () => void;
}

function timeAgo(iso: string) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'الآن';
  if (min < 60) return `${min} د`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} س`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} ي`;
  return new Date(iso).toLocaleDateString('ar', { day: 'numeric', month: 'short' });
}

export function MessagesInbox({ me, initialPartner, onInitialPartnerHandled }: MessagesInboxProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [openChat, setOpenChat] = useState<{ id: string; partner: ChatPartner } | null>(null);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<ChatPartner[]>([]);
  const [searching, setSearching] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setConversations(await listConversations(me));
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [me]);

  useEffect(() => {
    refresh();
    const channel = supabase
      .channel(`inbox-${me}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => refresh())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [me, refresh]);

  const startChat = useCallback(async (partner: ChatPartner) => {
    setOpening(partner.user_id);
    try {
      const id = await getOrCreateConversation(me, partner.user_id);
      setPicker(false);
      setQuery('');
      setOpenChat({ id, partner });
    } catch {
      setError(true);
    } finally {
      setOpening(null);
    }
  }, [me]);

  useEffect(() => {
    if (initialPartner) {
      startChat(initialPartner);
      onInitialPartnerHandled?.();
    }
  }, [initialPartner, startChat, onInitialPartnerHandled]);

  useEffect(() => {
    if (!picker) return;
    setSearching(true);
    const t = setTimeout(async () => {
      setUsers(await searchUsers(query, me));
      setSearching(false);
    }, 250);
    return () => clearTimeout(t);
  }, [picker, query, me]);

  if (openChat) {
    return (
      <ChatScreen
        conversationId={openChat.id}
        partner={openChat.partner}
        me={me}
        onBack={() => { setOpenChat(null); refresh(); }}
      />
    );
  }

  return (
    <div className="relative flex-1 flex flex-col min-h-0">
      <div className="flex items-center justify-between px-4 py-3">
        <p className="text-white/50 text-xs font-semibold">المحادثات</p>
        <button
          onClick={() => setPicker(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FE2C55] text-white text-xs font-bold active:scale-95 transition-transform"
        >
          <PenSquare className="w-3.5 h-3.5" /> رسالة جديدة
        </button>
      </div>

      <div className="flex-1 overflow-y-auto pb-24">
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-2 border-white/20 border-t-[#FE2C55] rounded-full animate-spin" />
          </div>
        ) : error && conversations.length === 0 ? (
          <div className="flex flex-col items-center py-20 text-white/50 gap-2">
            <AlertCircle className="w-8 h-8" />
            <p className="text-sm">تعذر تحميل الرسائل</p>
            <button onClick={refresh} className="text-[#FE2C55] text-sm font-semibold">إعادة المحاولة</button>
          </div>
        ) : conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center px-8">
            <div className="w-16 h-16 rounded-full bg-neutral-900 flex items-center justify-center mb-4">
              <MessageCircle className="w-8 h-8 text-white/30" />
            </div>
            <p className="text-white font-bold mb-1">لا توجد رسائل بعد</p>
            <p className="text-white/40 text-sm leading-relaxed">تواصل مع أصدقائك والمبدعين برسائل خاصة</p>
            <button
              onClick={() => setPicker(true)}
              className="mt-5 px-6 py-2.5 rounded-full bg-white text-black text-sm font-bold active:scale-95 transition-transform"
            >
              ابدأ محادثة
            </button>
          </div>
        ) : (
          <div>
            {conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => setOpenChat({ id: c.id, partner: c.partner })}
                className="w-full flex items-center gap-3 px-4 py-3 text-right hover:bg-white/[0.03] active:bg-white/[0.06] transition-colors"
              >
                <Avatar partner={c.partner} size={50} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className={`text-white text-[15px] truncate ${c.unread ? 'font-bold' : 'font-semibold'}`}>
                      {c.partner.display_name}
                    </p>
                    <span className="text-white/35 text-[11px] shrink-0">{timeAgo(c.last_message_at)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p className={`text-sm truncate ${c.unread ? 'text-white' : 'text-white/45'}`}>
                      {c.last_sender_id === me && 'أنت: '}{c.last_message}
                    </p>
                    {c.unread > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#FE2C55] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        {c.unread > 99 ? '99+' : c.unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {picker && (
        <div className="absolute inset-0 z-[10000] flex flex-col justify-end bg-black/60 animate-fade-in" onClick={() => setPicker(false)}>
          <div
            className="bg-neutral-900 rounded-t-3xl h-[75%] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 pt-4 pb-2">
              <p className="text-white font-bold">رسالة جديدة</p>
              <button onClick={() => setPicker(false)} aria-label="إغلاق" className="w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center">
                <X className="w-4 h-4 text-white" />
              </button>
            </div>
            <div className="px-4 pb-3">
              <div className="flex items-center gap-2 bg-neutral-800 rounded-full px-4 py-2.5">
                <Search className="w-4 h-4 text-white/40" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ابحث عن مستخدم..."
                  className="flex-1 bg-transparent text-white placeholder-white/35 text-sm outline-none"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {searching ? (
                <div className="flex justify-center py-10">
                  <div className="w-6 h-6 border-2 border-white/20 border-t-[#FE2C55] rounded-full animate-spin" />
                </div>
              ) : users.length === 0 ? (
                <p className="text-center text-white/40 text-sm py-10">لا يوجد مستخدمون</p>
              ) : (
                users.map((u) => (
                  <button
                    key={u.user_id}
                    onClick={() => startChat(u)}
                    disabled={opening !== null}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-right hover:bg-white/[0.04] transition-colors disabled:opacity-60"
                  >
                    <Avatar partner={u} size={42} />
                    <p className="flex-1 text-white text-sm font-semibold truncate">{u.display_name}</p>
                    {opening === u.user_id && (
                      <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

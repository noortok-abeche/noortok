import { useEffect, useRef, useState, useCallback } from 'react';
import { ArrowRight, Send, Trash2, CheckCheck, Check, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  loadMessages, sendMessage, markConversationRead, deleteMessage,
  type ChatPartner, type Message,
} from '@/lib/messages';

interface ChatScreenProps {
  conversationId: string;
  partner: ChatPartner;
  me: string;
  onBack: () => void;
}

export function Avatar({ partner, size = 40 }: { partner: ChatPartner; size?: number }) {
  if (partner.avatar_url) {
    return (
      <img
        src={partner.avatar_url}
        alt={partner.display_name}
        className="rounded-full object-cover shrink-0"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="rounded-full bg-gradient-to-br from-[#FE2C55] to-amber-500 flex items-center justify-center text-white font-bold shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {partner.display_name.charAt(0).toUpperCase()}
    </div>
  );
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return 'اليوم';
  if (d.toDateString() === yesterday.toDateString()) return 'أمس';
  return d.toLocaleDateString('ar', { day: 'numeric', month: 'long' });
}

export function ChatScreen({ conversationId, partner, me, onBack }: ChatScreenProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }));
  }, []);

  useEffect(() => {
    let active = true;
    loadMessages(conversationId)
      .then((msgs) => {
        if (!active) return;
        setMessages(msgs);
        scrollToBottom();
        markConversationRead(conversationId, me);
      })
      .catch(() => active && setLoadError(true))
      .finally(() => active && setLoading(false));

    const channel = supabase
      .channel(`chat-${conversationId}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const msg = payload.new as Message;
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          scrollToBottom();
          if (msg.sender_id !== me) markConversationRead(conversationId, me);
        })
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const msg = payload.new as Message;
          setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, read_at: msg.read_at } : m)));
        })
      .on('postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages' },
        (payload) => {
          const id = (payload.old as { id?: string }).id;
          if (id) setMessages((prev) => prev.filter((m) => m.id !== id));
        })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [conversationId, me, scrollToBottom]);

  const handleSend = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setSendError(false);
    try {
      const msg = await sendMessage(conversationId, body);
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setText('');
      scrollToBottom();
    } catch {
      setSendError(true);
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSelectedId(null);
    if (await deleteMessage(id)) setMessages((prev) => prev.filter((m) => m.id !== id));
  };

  const lastOwnId = [...messages].reverse().find((m) => m.sender_id === me)?.id;

  return (
    <div className="absolute inset-0 z-[10000] bg-neutral-950 flex flex-col animate-fade-in" dir="rtl">
      <div className="flex items-center gap-3 px-4 pt-5 pb-3 border-b border-neutral-800 shrink-0 bg-neutral-950/95 backdrop-blur">
        <button
          onClick={onBack}
          aria-label="رجوع"
          className="w-9 h-9 rounded-full bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform"
        >
          <ArrowRight className="w-5 h-5 text-white" />
        </button>
        <Avatar partner={partner} size={38} />
        <div className="flex-1 min-w-0">
          <p className="text-white font-bold text-[15px] truncate">{partner.display_name}</p>
          <p className="text-white/40 text-xs">رسالة خاصة</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4" onClick={() => setSelectedId(null)}>
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-2 border-white/20 border-t-[#FE2C55] rounded-full animate-spin" />
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center py-20 text-white/50 gap-2">
            <AlertCircle className="w-8 h-8" />
            <p className="text-sm">تعذر تحميل الرسائل</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center py-16 text-center gap-3">
            <Avatar partner={partner} size={80} />
            <p className="text-white font-bold text-lg">{partner.display_name}</p>
            <p className="text-white/40 text-sm max-w-[240px] leading-relaxed">
              ابدأ المحادثة — قل السلام عليكم
            </p>
            <button
              onClick={() => setText('السلام عليكم')}
              className="mt-2 px-5 py-2 rounded-full bg-neutral-800 text-white text-sm font-semibold hover:bg-neutral-700 transition-colors"
            >
              السلام عليكم
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {messages.map((m, i) => {
              const mine = m.sender_id === me;
              const prev = messages[i - 1];
              const showDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
              const grouped = prev && prev.sender_id === m.sender_id && !showDay;
              return (
                <div key={m.id}>
                  {showDay && (
                    <div className="flex justify-center my-4">
                      <span className="text-[11px] text-white/40 bg-neutral-900 px-3 py-1 rounded-full">
                        {dayLabel(m.created_at)}
                      </span>
                    </div>
                  )}
                  <div className={`flex items-end gap-2 ${mine ? 'justify-start' : 'justify-end'} ${grouped ? 'mt-0.5' : 'mt-2'}`}>
                    {!mine && !grouped && <Avatar partner={partner} size={26} />}
                    {!mine && grouped && <div className="w-[26px]" />}
                    <div className="max-w-[75%] flex flex-col">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); if (mine) setSelectedId(selectedId === m.id ? null : m.id); }}
                        className={`text-right px-3.5 py-2 text-[15px] leading-relaxed break-words whitespace-pre-wrap transition-transform active:scale-[0.98] ${
                          mine
                            ? 'bg-[#FE2C55] text-white rounded-2xl rounded-br-md'
                            : 'bg-neutral-800 text-white rounded-2xl rounded-bl-md'
                        }`}
                      >
                        {m.body}
                      </button>
                      <div className={`flex items-center gap-1 mt-0.5 text-[10px] text-white/35 ${mine ? 'justify-start' : 'justify-end'}`}>
                        <span>{formatTime(m.created_at)}</span>
                        {mine && m.id === lastOwnId && (
                          m.read_at
                            ? <span className="flex items-center gap-0.5 text-sky-400"><CheckCheck className="w-3 h-3" />تمت المشاهدة</span>
                            : <Check className="w-3 h-3" />
                        )}
                      </div>
                      {selectedId === m.id && (
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDelete(m.id); }}
                          className="mt-1 self-start flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-neutral-800 text-red-400 text-xs font-semibold animate-fade-in"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> حذف الرسالة
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {sendError && (
        <p className="text-center text-xs text-red-400 pb-1">لم يتم إرسال الرسالة، حاول مرة أخرى</p>
      )}
      <div className="shrink-0 border-t border-neutral-800 px-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))] flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 2000))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
          }}
          rows={1}
          placeholder="اكتب رسالة..."
          className="flex-1 resize-none max-h-28 bg-neutral-900 text-white placeholder-white/35 rounded-3xl px-4 py-2.5 text-[15px] outline-none focus:ring-1 focus:ring-[#FE2C55]/60 transition-shadow"
        />
        <button
          onClick={handleSend}
          disabled={!text.trim() || sending}
          aria-label="إرسال"
          className="w-11 h-11 rounded-full bg-[#FE2C55] flex items-center justify-center shrink-0 disabled:opacity-30 active:scale-90 transition-all"
        >
          {sending
            ? <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            : <Send className="w-5 h-5 text-white -scale-x-100" />}
        </button>
      </div>
    </div>
  );
}

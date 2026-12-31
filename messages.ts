import { supabase } from '@/lib/supabase';

export interface ChatPartner {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
}

export interface Conversation {
  id: string;
  user_a: string;
  user_b: string;
  last_message: string | null;
  last_message_at: string;
  last_sender_id: string | null;
  partner: ChatPartner;
  unread: number;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

const PARTNER_FIELDS = 'user_id, display_name, avatar_url';

export async function fetchPartners(ids: string[]): Promise<Map<string, ChatPartner>> {
  const map = new Map<string, ChatPartner>();
  if (ids.length === 0) return map;
  const { data } = await supabase.from('public_profiles').select(PARTNER_FIELDS).in('user_id', ids);
  (data ?? []).forEach((p: ChatPartner) => map.set(p.user_id, p));
  return map;
}

function fallbackPartner(id: string): ChatPartner {
  return { user_id: id, display_name: 'مستخدم', avatar_url: null };
}

export async function listConversations(me: string): Promise<Conversation[]> {
  const { data, error } = await supabase
    .from('conversations')
    .select('id, user_a, user_b, last_message, last_message_at, last_sender_id')
    .or(`user_a.eq.${me},user_b.eq.${me}`)
    .order('last_message_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length === 0) return [];

  const otherIds = rows.map((c) => (c.user_a === me ? c.user_b : c.user_a));
  const [partners, unreadRes] = await Promise.all([
    fetchPartners([...new Set(otherIds)]),
    supabase
      .from('messages')
      .select('conversation_id')
      .in('conversation_id', rows.map((c) => c.id))
      .is('read_at', null)
      .neq('sender_id', me),
  ]);

  const unreadMap = new Map<string, number>();
  (unreadRes.data ?? []).forEach((m: { conversation_id: string }) => {
    unreadMap.set(m.conversation_id, (unreadMap.get(m.conversation_id) ?? 0) + 1);
  });

  return rows
    .filter((c) => c.last_message)
    .map((c, i) => ({
      ...c,
      partner: partners.get(otherIds[i]) ?? fallbackPartner(otherIds[i]),
      unread: unreadMap.get(c.id) ?? 0,
    }));
}

export async function getOrCreateConversation(me: string, other: string): Promise<string> {
  const [user_a, user_b] = me < other ? [me, other] : [other, me];
  const { data: existing, error: findErr } = await supabase
    .from('conversations')
    .select('id')
    .eq('user_a', user_a)
    .eq('user_b', user_b)
    .maybeSingle();
  if (findErr) throw findErr;
  if (existing) return existing.id;

  const { data, error } = await supabase
    .from('conversations')
    .insert({ user_a, user_b })
    .select('id')
    .single();
  if (error) {
    // Lost a race with the other participant creating the same pair
    const { data: retry } = await supabase
      .from('conversations').select('id').eq('user_a', user_a).eq('user_b', user_b).maybeSingle();
    if (retry) return retry.id;
    throw error;
  }
  return data.id;
}

export async function loadMessages(conversationId: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('id, conversation_id, sender_id, body, read_at, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) throw error;
  return data ?? [];
}

export async function sendMessage(conversationId: string, body: string): Promise<Message> {
  const { data, error } = await supabase
    .from('messages')
    .insert({ conversation_id: conversationId, body })
    .select('id, conversation_id, sender_id, body, read_at, created_at')
    .single();
  if (error) throw error;
  return data;
}

export async function markConversationRead(conversationId: string, me: string): Promise<void> {
  await supabase
    .from('messages')
    .update({ read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .neq('sender_id', me)
    .is('read_at', null);
}

export async function deleteMessage(id: string): Promise<boolean> {
  const { error } = await supabase.from('messages').delete().eq('id', id);
  return !error;
}

export async function searchUsers(query: string, me: string): Promise<ChatPartner[]> {
  const q = query.trim().replace(/[%_,()]/g, '');
  let req = supabase.from('public_profiles').select(PARTNER_FIELDS).neq('user_id', me).limit(20);
  if (q) req = req.ilike('display_name', `%${q}%`);
  const { data } = await req;
  return (data ?? []) as ChatPartner[];
}

export async function countUnreadMessages(me: string): Promise<number> {
  const { data: convs } = await supabase
    .from('conversations').select('id').or(`user_a.eq.${me},user_b.eq.${me}`);
  const ids = (convs ?? []).map((c) => c.id);
  if (ids.length === 0) return 0;
  const { count } = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .in('conversation_id', ids)
    .is('read_at', null)
    .neq('sender_id', me);
  return count ?? 0;
}

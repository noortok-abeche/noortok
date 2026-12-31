import { supabase } from '@/lib/supabase';
import { fetchPartners, type ChatPartner } from '@/lib/messages';

export interface Story {
  id: string;
  user_id: string;
  media_url: string;
  media_type: 'image' | 'video';
  caption: string | null;
  caption_color: string | null;
  filter_id: string;
  created_at: string;
  expires_at: string;
}

export interface StoryGroup {
  author: ChatPartner;
  stories: Story[];
  allSeen: boolean;
  isMine: boolean;
}

export interface StoryViewer {
  viewer: ChatPartner;
  viewed_at: string;
}

const STORY_FIELDS = 'id, user_id, media_url, media_type, caption, caption_color, filter_id, created_at, expires_at';

export async function loadStoryGroups(me: string): Promise<StoryGroup[]> {
  const { data: follows } = await supabase.from('follows').select('following_id').eq('follower_id', me);
  const authorIds = [me, ...new Set((follows ?? []).map((f: { following_id: string }) => f.following_id))];

  const { data, error } = await supabase
    .from('stories')
    .select(STORY_FIELDS)
    .in('user_id', authorIds)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: true });
  if (error) throw error;
  const stories = (data ?? []) as Story[];
  if (stories.length === 0) return [];

  const [partners, viewsRes] = await Promise.all([
    fetchPartners([...new Set(stories.map((s) => s.user_id))]),
    supabase.from('story_views').select('story_id').eq('viewer_id', me).in('story_id', stories.map((s) => s.id)),
  ]);
  const seen = new Set((viewsRes.data ?? []).map((v: { story_id: string }) => v.story_id));

  const byAuthor = new Map<string, Story[]>();
  stories.forEach((s) => byAuthor.set(s.user_id, [...(byAuthor.get(s.user_id) ?? []), s]));

  const groups: StoryGroup[] = [...byAuthor.entries()].map(([uid, list]) => ({
    author: partners.get(uid) ?? { user_id: uid, display_name: 'مستخدم', avatar_url: null },
    stories: list,
    isMine: uid === me,
    allSeen: uid === me || list.every((s) => seen.has(s.id)),
  }));

  return groups.sort((a, b) => {
    if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
    if (a.allSeen !== b.allSeen) return a.allSeen ? 1 : -1;
    const lastA = a.stories[a.stories.length - 1].created_at;
    const lastB = b.stories[b.stories.length - 1].created_at;
    return lastB.localeCompare(lastA);
  });
}

export function firstUnseenIndex(group: StoryGroup, seenIds: Set<string>): number {
  const i = group.stories.findIndex((s) => !seenIds.has(s.id));
  return i === -1 ? 0 : i;
}

export async function markStoryViewed(storyId: string): Promise<void> {
  await supabase.from('story_views').upsert({ story_id: storyId }, { onConflict: 'story_id,viewer_id', ignoreDuplicates: true });
}

export async function loadSeenIds(me: string, storyIds: string[]): Promise<Set<string>> {
  if (storyIds.length === 0) return new Set();
  const { data } = await supabase.from('story_views').select('story_id').eq('viewer_id', me).in('story_id', storyIds);
  return new Set((data ?? []).map((v: { story_id: string }) => v.story_id));
}

export async function loadStoryViewers(storyId: string): Promise<StoryViewer[]> {
  const { data } = await supabase
    .from('story_views')
    .select('viewer_id, viewed_at')
    .eq('story_id', storyId)
    .order('viewed_at', { ascending: false });
  const rows = (data ?? []) as { viewer_id: string; viewed_at: string }[];
  const partners = await fetchPartners(rows.map((r) => r.viewer_id));
  return rows.map((r) => ({
    viewer: partners.get(r.viewer_id) ?? { user_id: r.viewer_id, display_name: 'مستخدم', avatar_url: null },
    viewed_at: r.viewed_at,
  }));
}

export async function deleteStory(id: string): Promise<boolean> {
  const { error } = await supabase.from('stories').delete().eq('id', id);
  return !error;
}

export async function publishStory(input: {
  file: File;
  caption: string;
  captionColor: string;
  filterId: string;
  userId: string;
}): Promise<void> {
  const isVideo = input.file.type.startsWith('video/');
  const ext = input.file.name.split('.').pop() || (isVideo ? 'webm' : 'jpg');
  const path = `stories/${input.userId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const { error: upErr } = await supabase.storage.from('videos').upload(path, input.file, {
    contentType: input.file.type || (isVideo ? 'video/webm' : 'image/jpeg'),
    cacheControl: '3600',
  });
  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from('videos').getPublicUrl(path);

  const caption = input.caption.trim().slice(0, 80);
  const { error } = await supabase.from('stories').insert({
    media_url: pub.publicUrl,
    media_type: isVideo ? 'video' : 'image',
    caption: caption || null,
    caption_color: caption ? input.captionColor : null,
    filter_id: input.filterId,
  });
  if (error) throw error;
}

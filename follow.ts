import { supabase } from '@/lib/supabase';

export type FollowCategory = 'Islamic Scholars' | 'Quran Reciters' | 'Friends' | 'Other';

export const CATEGORIES: FollowCategory[] = ['Islamic Scholars', 'Quran Reciters', 'Friends', 'Other'];

export const CATEGORY_LABELS_AR: Record<FollowCategory, string> = {
  'Islamic Scholars': 'العلماء',
  'Quran Reciters': 'قراء القرآن',
  'Friends': 'الأصدقاء',
  'Other': 'أخرى',
};

export interface FollowerEntry {
  follower_id: string;
  display_name: string;
  avatar_url: string | null;
  mutual: boolean;
}

export interface FollowingEntry {
  following_id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  category: string;
  followed_at: string;
  last_video_at: string | null;
  is_online: boolean;
  mutual: boolean;
}

export interface FollowNotification {
  id: string;
  video_id: string;
  creator_id: string;
  creator_name: string;
  video_title: string;
  read: boolean;
  created_at: string;
}

// Follow a user
export async function followUser(userId: string, targetId: string): Promise<boolean> {
  if (userId === targetId) return false;
  const { error } = await supabase
    .from('follows')
    .insert({ follower_id: userId, following_id: targetId });
  if (error) {
    // Queue for offline sync
    await supabase.from('follow_queue').insert({
      user_id: userId, target_id: targetId, action: 'follow',
    });
    return false;
  }
  return true;
}

// Unfollow a user
export async function unfollowUser(userId: string, targetId: string): Promise<boolean> {
  const { error } = await supabase
    .from('follows')
    .delete()
    .eq('follower_id', userId)
    .eq('following_id', targetId);
  if (error) {
    await supabase.from('follow_queue').insert({
      user_id: userId, target_id: targetId, action: 'unfollow',
    });
    return false;
  }
  // Clean up category
  await supabase.from('follow_categories').delete().eq('user_id', userId).eq('following_id', targetId);
  return true;
}

// Check if following
export async function isFollowing(userId: string, targetId: string): Promise<boolean> {
  const { data } = await supabase
    .from('follows')
    .select('id')
    .eq('follower_id', userId)
    .eq('following_id', targetId)
    .maybeSingle();
  return !!data;
}

// Get all following with profile info, category, mutual status, and last post time
export async function getFollowingList(userId: string): Promise<FollowingEntry[]> {
  const { data: follows } = await supabase
    .from('follows')
    .select('following_id, created_at')
    .eq('follower_id', userId)
    .order('created_at', { ascending: false });

  if (!follows || follows.length === 0) return [];

  const followingIds = follows.map((f) => f.following_id);

  // Batch: get profiles, mutual follows, last video per creator
  const [
    { data: profiles },
    { data: mutualData },
    { data: lastVideos },
    { data: categories },
  ] = await Promise.all([
    supabase.from('public_profiles').select('user_id, display_name, avatar_url, bio').in('user_id', followingIds),
    supabase.from('follows').select('follower_id').eq('following_id', userId).in('follower_id', followingIds),
    supabase.from('videos').select('user_id, created_at').in('user_id', followingIds).order('created_at', { ascending: false }),
    supabase.from('follow_categories').select('following_id, category').eq('user_id', userId).in('following_id', followingIds),
  ]);

  const profileMap = new Map<string, { display_name: string; avatar_url: string | null; bio: string | null }>();
  (profiles || []).forEach((p: { user_id: string; display_name: string; avatar_url: string | null; bio: string | null }) => {
    profileMap.set(p.user_id, { display_name: p.display_name, avatar_url: p.avatar_url, bio: p.bio });
  });

  const mutualSet = new Set<string>((mutualData || []).map((m: { follower_id: string }) => m.follower_id));
  const categoryMap = new Map<string, string>((categories || []).map((category: { following_id: string; category: string }) => [category.following_id, category.category]));

  // Get last video time per user (videos are sorted desc, so first match is latest)
  const lastVideoMap = new Map<string, string>();
  (lastVideos || []).forEach((v: { user_id: string; created_at: string }) => {
    if (!lastVideoMap.has(v.user_id)) lastVideoMap.set(v.user_id, v.created_at);
  });

  return follows.map((f) => {
    const profile = profileMap.get(f.following_id);
    return {
      following_id: f.following_id,
      display_name: profile?.display_name ?? 'مستخدم',
      avatar_url: profile?.avatar_url ?? null,
      bio: profile?.bio ?? null,
      category: categoryMap.get(f.following_id) ?? 'Friends',
      followed_at: f.created_at,
      last_video_at: lastVideoMap.get(f.following_id) ?? null,
      is_online: false,
      mutual: mutualSet.has(f.following_id),
    };
  });
}

// Get followers list
export async function getFollowersList(userId: string): Promise<FollowerEntry[]> {
  const { data: follows } = await supabase
    .from('follows')
    .select('follower_id, created_at')
    .eq('following_id', userId)
    .order('created_at', { ascending: false });

  if (!follows || follows.length === 0) return [];

  const followerIds = follows.map((f) => f.follower_id);

  const [
    { data: profiles },
    { data: mutualData },
  ] = await Promise.all([
    supabase.from('public_profiles').select('user_id, display_name, avatar_url').in('user_id', followerIds),
    supabase.from('follows').select('following_id').eq('follower_id', userId).in('following_id', followerIds),
  ]);

  const profileMap = new Map<string, { display_name: string; avatar_url: string | null }>();
  (profiles || []).forEach((p: { user_id: string; display_name: string; avatar_url: string | null }) => {
    profileMap.set(p.user_id, { display_name: p.display_name, avatar_url: p.avatar_url });
  });

  const mutualSet = new Set<string>((mutualData || []).map((m: { following_id: string }) => m.following_id));

  return follows.map((f) => ({
    follower_id: f.follower_id,
    display_name: profileMap.get(f.follower_id)?.display_name ?? 'مستخدم',
    avatar_url: profileMap.get(f.follower_id)?.avatar_url ?? null,
    mutual: mutualSet.has(f.follower_id),
  }));
}

// Set category for a followed account
export async function setFollowCategory(userId: string, targetId: string, category: FollowCategory): Promise<boolean> {
  const { error } = await supabase
    .from('follow_categories')
    .upsert({ user_id: userId, following_id: targetId, category }, { onConflict: 'user_id,following_id' });
  return !error;
}

// Get follow counts
export async function getFollowCounts(userId: string): Promise<{ following: number; followers: number }> {
  const [
    { count: following },
    { count: followers },
  ] = await Promise.all([
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', userId),
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', userId),
  ]);
  return { following: following ?? 0, followers: followers ?? 0 };
}

// Get notifications for new posts by followed creators
export async function getFollowNotifications(userId: string): Promise<FollowNotification[]> {
  const { data, error } = await supabase
    .from('follow_notifications')
    .select(`
      id, video_id, creator_id, read, created_at,
      videos!inner(title),
      noortok_users!inner(display_name)
    `)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);

  if (error || !data) return [];

  return data.map((n) => {
    const video = n.videos as unknown as { title: string };
    const creator = n.noortok_users as unknown as { display_name: string };
    return {
      id: n.id,
      video_id: n.video_id,
      creator_id: n.creator_id,
      creator_name: creator?.display_name ?? 'مستخدم',
      video_title: video?.title ?? '',
      read: n.read,
      created_at: n.created_at,
    };
  });
}

// Mark notification as read
export async function markNotificationRead(notificationId: string): Promise<void> {
  await supabase.from('follow_notifications').update({ read: true }).eq('id', notificationId);
}

// Mark all notifications as read
export async function markAllNotificationsRead(userId: string): Promise<void> {
  await supabase.from('follow_notifications').update({ read: true }).eq('user_id', userId).eq('read', false);
}

// Get unread notification count
export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const { count } = await supabase
    .from('follow_notifications')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('read', false);
  return count ?? 0;
}

// Sync offline queued follow actions
export async function syncFollowQueue(userId: string): Promise<number> {
  const { data: queue } = await supabase
    .from('follow_queue')
    .select('*')
    .eq('user_id', userId)
    .eq('synced', false);

  if (!queue || queue.length === 0) return 0;

  let synced = 0;
  for (const item of queue) {
    let success = false;
    if (item.action === 'follow') {
      const { error } = await supabase.from('follows').insert({ follower_id: userId, following_id: item.target_id });
      success = !error;
    } else {
      const { error } = await supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', item.target_id);
      success = !error;
    }
    if (success) {
      await supabase.from('follow_queue').update({ synced: true }).eq('id', item.id);
      synced++;
    }
  }
  return synced;
}

// Create notifications for all followers when a new video is posted
export async function notifyFollowersOfNewVideo(creatorId: string, videoId: string): Promise<void> {
  const { data: followers } = await supabase
    .from('follows')
    .select('follower_id')
    .eq('following_id', creatorId);

  if (!followers || followers.length === 0) return;

  const inserts = followers.map((f) => ({
    user_id: f.follower_id,
    video_id: videoId,
    creator_id: creatorId,
  }));

  await supabase.from('follow_notifications').insert(inserts);
}

// Realtime subscription for follow count changes
export function subscribeToFollowChanges(userId: string, onCountChange: () => void) {
  const channel = supabase
    .channel(`follow_changes_${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'follows', filter: `following_id=eq.${userId}` }, onCountChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'follows', filter: `follower_id=eq.${userId}` }, onCountChange)
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

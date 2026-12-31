import { supabase } from '@/lib/supabase';

export const BANNED_MESSAGE = 'تم إيقاف حسابك عن النشر بسبب مخالفة إرشادات المجتمع.';
export const FLAGGED_MESSAGE = 'تم حجب منشورك مؤقتاً لاحتمال مخالفته لإرشادات المجتمع، وسيراجعه فريق الإدارة.';

export const MODERATION_NOTE_LABELS: Record<string, string> = {
  auto_flagged_caption: 'كلمات مخالفة في الوصف',
  auto_hidden_reports: 'حُجب تلقائياً بعد عدة بلاغات',
  owner_banned: 'صاحبه محظور',
  auto_flagged_ai: 'رصده الفحص الذكي كمحتوى غير لائق',
};

const SCAN_TIMEOUT_MS = 25000;
const FRAME_POSITIONS = [0.2, 0.5, 0.8];
const FRAME_WIDTH = 384;

function extractVideoFrames(file: File): Promise<string[]> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const frames: string[] = [];
    let index = 0;
    const finish = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(frames);
    };
    const timer = setTimeout(finish, 10000);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.addEventListener('error', finish);
    video.addEventListener('loadedmetadata', () => {
      if (!Number.isFinite(video.duration) || video.duration <= 0) {
        finish();
        return;
      }
      video.currentTime = video.duration * FRAME_POSITIONS[0];
    });
    video.addEventListener('seeked', () => {
      const canvas = document.createElement('canvas');
      const ratio = video.videoWidth ? video.videoHeight / video.videoWidth : 16 / 9;
      canvas.width = FRAME_WIDTH;
      canvas.height = Math.round(FRAME_WIDTH * ratio);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        frames.push(canvas.toDataURL('image/jpeg', 0.7));
      }
      index += 1;
      if (index >= FRAME_POSITIONS.length) {
        finish();
        return;
      }
      video.currentTime = video.duration * FRAME_POSITIONS[index];
    });
    video.src = url;
  });
}

export async function scanPublishedVideo(videoId: string, file: File): Promise<'hidden' | 'clean'> {
  try {
    const frames = file.type.startsWith('video/') ? await extractVideoFrames(file) : [];
    const call = supabase.functions.invoke('moderate-video', { body: { video_id: videoId, frames } });
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), SCAN_TIMEOUT_MS));
    const res = await Promise.race([call, timeout]);
    if (!res) return 'clean';
    if (res.error) {
      console.error('content scan failed', res.error);
      return 'clean';
    }
    return res.data?.status === 'hidden' ? 'hidden' : 'clean';
  } catch (err) {
    console.error('content scan failed', err);
    return 'clean';
  }
}

export async function isCurrentUserBanned(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_banned_user');
  if (error) {
    console.error('ban check failed', error);
    return false;
  }
  return data === true;
}

export function isPermissionError(error: { code?: string } | null): boolean {
  return error?.code === '42501';
}

type RpcResult = { success: boolean; error?: string; [key: string]: unknown };

async function callRpc(fn: string, args: Record<string, unknown>): Promise<RpcResult> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`${fn} failed`, error);
    return { success: false, error: 'request_failed' };
  }
  if (!data || typeof data !== 'object' || typeof (data as RpcResult).success !== 'boolean') {
    return { success: false, error: 'bad_response' };
  }
  return data as RpcResult;
}

export function reportVideo(videoId: string, reason: string) {
  return callRpc('report_video', { p_video_id: videoId, p_reason: reason });
}

export function adminRemoveVideo(videoId: string, banOwner: boolean, reason?: string) {
  return callRpc('admin_remove_video', { p_video_id: videoId, p_ban_owner: banOwner, p_reason: reason ?? null });
}

export function adminBanUser(userId: string, reason: string) {
  return callRpc('admin_ban_user', { p_user_id: userId, p_reason: reason, p_hide_content: true });
}

export function adminUnbanUser(userId: string) {
  return callRpc('admin_unban_user', { p_user_id: userId });
}

export interface AdminUserRow {
  user_id: string;
  display_name: string;
  phone: string | null;
  avatar_url: string | null;
  bio: string | null;
  created_at: string;
  is_admin: boolean;
  is_banned: boolean;
  ban_reason: string | null;
  balance: number;
  videos_count: number;
  followers_count: number;
}

export async function adminListUsers(search: string): Promise<AdminUserRow[]> {
  const { data, error } = await supabase.rpc('admin_list_users', { p_search: search || null });
  if (error) throw error;
  if (!Array.isArray(data)) return [];
  return data.map((u) => ({ ...u, videos_count: Number(u.videos_count), followers_count: Number(u.followers_count) }));
}

export function adminUpdateUserProfile(userId: string, displayName: string, bio: string, removeAvatar: boolean) {
  return callRpc('admin_update_user_profile', {
    p_user_id: userId, p_display_name: displayName, p_bio: bio, p_remove_avatar: removeAvatar,
  });
}

export function adminSetUserAdmin(userId: string, makeAdmin: boolean) {
  return callRpc('admin_set_user_admin', { p_user_id: userId, p_make_admin: makeAdmin });
}

export function adminAdjustBalance(userId: string, delta: number, note: string) {
  return callRpc('admin_adjust_balance', { p_user_id: userId, p_delta: delta, p_note: note });
}

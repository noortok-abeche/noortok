import { supabase } from '@/lib/supabase';
import type { Video } from '@/lib/types';

export interface Sound {
  id: string;
  user_id: string;
  title: string;
  audio_url: string;
  source_video_id: string | null;
  uses_count: number;
  created_at: string;
}

const SOUND_COLUMNS = 'id, user_id, title, audio_url, source_video_id, uses_count, created_at';
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

export async function listSounds(query: string): Promise<Sound[]> {
  let req = supabase.from('sounds').select(SOUND_COLUMNS).order('uses_count', { ascending: false }).order('created_at', { ascending: false }).limit(50);
  const q = query.trim().replace(/[%,()]/g, '');
  if (q) req = req.ilike('title', `%${q}%`);
  const { data, error } = await req;
  if (error) throw error;
  return (data ?? []) as Sound[];
}

export async function getSound(id: string): Promise<Sound | null> {
  const { data, error } = await supabase.from('sounds').select(SOUND_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as Sound | null) ?? null;
}

export async function getOrCreateVideoSound(videoId: string): Promise<Sound | null> {
  const { data, error } = await supabase.rpc('get_or_create_video_sound', { p_video: videoId });
  if (error) throw error;
  return typeof data === 'string' ? getSound(data) : null;
}

export async function loadSoundVideos(soundId: string, sourceVideoId: string | null): Promise<Video[]> {
  const filter = sourceVideoId ? `sound_id.eq.${soundId},id.eq.${sourceVideoId}` : `sound_id.eq.${soundId}`;
  const { data, error } = await supabase
    .from('videos')
    .select('*')
    .eq('status', 'approved')
    .or(filter)
    .order('created_at', { ascending: false })
    .limit(60);
  if (error) throw error;
  return (data ?? []) as Video[];
}

export async function uploadSound(file: File, title: string, userId: string): Promise<Sound> {
  if (!file.type.startsWith('audio/')) throw new Error('invalid-type');
  if (file.size > MAX_AUDIO_BYTES) throw new Error('too-large');
  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
  const path = `sounds/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error: upErr } = await supabase.storage.from('videos').upload(path, file, { contentType: file.type, cacheControl: '3600' });
  if (upErr) throw upErr;
  const { data: pub } = supabase.storage.from('videos').getPublicUrl(path);
  const { data, error } = await supabase
    .from('sounds')
    .insert({ title: title.trim().slice(0, 80), audio_url: pub.publicUrl })
    .select(SOUND_COLUMNS)
    .single();
  if (error) throw error;
  return data as Sound;
}

import { supabase } from '@/lib/supabase';

export interface AdRevenueSummary {
  totalRevenue: number;
  todayRevenue: number;
  monthRevenue: number;
  totalImpressions: number;
  todayImpressions: number;
  totalClicks: number;
  todayClicks: number;
  eCPM: number;
}

export interface TopEarningVideo {
  video_id: string;
  title: string;
  creator: string;
  impressions: number;
  revenue: number;
}

export interface UserReward {
  id: string;
  reward_type: 'badge_star' | 'free_filter' | 'live_priority' | 'algorithm_boost';
  reward_value: string;
  granted_at: string;
}

export const REWARD_LABELS_AR: Record<string, string> = {
  badge_star: 'نجم نور',
  free_filter: 'فلتر نور مجاني',
  live_priority: 'أولية في البث المباشر',
  algorithm_boost: 'دعم الخوارزمية',
};

export const REWARD_ICONS: Record<string, string> = {
  badge_star: 'star',
  free_filter: 'sparkles',
  live_priority: 'radio',
  algorithm_boost: 'trending-up',
};

// Log an ad impression (called when an ad is viewed)
export async function logAdImpression(
  adId: string,
  slot: 'feed' | 'banner' | 'interstitial',
  userId?: string,
  videoId?: string,
): Promise<void> {
  await supabase.from('ad_impressions').insert({
    ad_id: adId,
    user_id: userId ?? null,
    slot,
    video_id: videoId ?? null,
    clicked: false,
  });
}

// Log an ad click
export async function logAdClick(
  adId: string,
  slot: 'feed' | 'banner' | 'interstitial',
  userId?: string,
  videoId?: string,
): Promise<void> {
  await supabase.from('ad_impressions').update({ clicked: true }).eq('ad_id', adId).order('created_at', { ascending: false }).limit(1);
}

// Log revenue to ad_revenue (owner-only table, but we try — it will be enforced by RLS)
export async function logAdRevenue(
  amount: number,
  adType: 'feed' | 'banner' | 'interstitial',
  adId?: string,
  videoId?: string,
): Promise<void> {
  // This will only succeed if the caller is the owner
  await supabase.from('ad_revenue').insert({
    amount,
    ad_type: adType,
    ad_id: adId ?? null,
    video_id: videoId ?? null,
    impressions: 1,
    clicks: 0,
  });
}

// Check if user is the owner
export async function isOwner(userId: string): Promise<boolean> {
  const { data } = await supabase
    .from('owner_config')
    .select('owner_user_id')
    .eq('id', 1)
    .maybeSingle();
  return data?.owner_user_id === userId;
}

// Set owner (first-time setup)
export async function setOwner(userId: string, admobEmail?: string): Promise<boolean> {
  const { error } = await supabase
    .from('owner_config')
    .upsert({ id: 1, owner_user_id: userId, admob_email: admobEmail ?? null, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  return !error;
}

// Verify admin password
export async function verifyAdminPassword(password: string): Promise<boolean> {
  const { data } = await supabase
    .from('owner_config')
    .select('admin_password')
    .eq('id', 1)
    .maybeSingle();
  return data?.admin_password === password;
}

// Get revenue summary (owner-only)
export async function getRevenueSummary(): Promise<AdRevenueSummary | null> {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const [
    { data: allRevenue },
    { data: todayRev },
    { data: monthRev },
    { count: todayImpCount },
    { count: totalImpCount },
  ] = await Promise.all([
    supabase.from('ad_revenue').select('amount, impressions, clicks'),
    supabase.from('ad_revenue').select('amount, impressions, clicks').gte('created_at', todayStart),
    supabase.from('ad_revenue').select('amount, impressions, clicks').gte('created_at', monthStart),
    supabase.from('ad_impressions').select('*', { count: 'exact', head: true }).gte('created_at', todayStart),
    supabase.from('ad_impressions').select('*', { count: 'exact', head: true }),
  ]);

  const totalRevenue = (allRevenue || []).reduce((s: number, r: { amount: number }) => s + Number(r.amount), 0);
  const todayRevenue = (todayRev || []).reduce((s: number, r: { amount: number }) => s + Number(r.amount), 0);
  const monthRevenue = (monthRev || []).reduce((s: number, r: { amount: number }) => s + Number(r.amount), 0);
  const totalImpressions = (allRevenue || []).reduce((s: number, r: { impressions: number }) => s + r.impressions, 0);
  const todayImpressions = todayImpCount ?? 0;
  const totalClicks = (allRevenue || []).reduce((s: number, r: { clicks: number }) => s + r.clicks, 0);
  const todayClicks = (todayRev || []).reduce((s: number, r: { clicks: number }) => s + r.clicks, 0);
  const eCPM = totalImpressions > 0 ? (totalRevenue / totalImpressions) * 1000 : 0;

  return {
    totalRevenue, todayRevenue, monthRevenue,
    totalImpressions, todayImpressions,
    totalClicks, todayClicks,
    eCPM,
  };
}

// Get top earning videos (owner-only)
export async function getTopEarningVideos(): Promise<TopEarningVideo[]> {
  const { data, error } = await supabase
    .from('ad_revenue')
    .select('video_id, amount, impressions')
    .not('video_id', 'is', null);

  if (error || !data) return [];

  const byVideo = new Map<string, { impressions: number; revenue: number }>();
  (data as { video_id: string; amount: number; impressions: number }[]).forEach((r) => {
    const existing = byVideo.get(r.video_id) ?? { impressions: 0, revenue: 0 };
    existing.impressions += r.impressions;
    existing.revenue += Number(r.amount);
    byVideo.set(r.video_id, existing);
  });

  const videoIds = [...byVideo.keys()];
  if (videoIds.length === 0) return [];

  const { data: videos } = await supabase
    .from('videos')
    .select('id, title, creator')
    .in('id', videoIds);

  const videoMap = new Map<string, { title: string; creator: string }>();
  (videos || []).forEach((v: { id: string; title: string; creator: string }) => {
    videoMap.set(v.id, { title: v.title, creator: v.creator });
  });

  return [...byVideo.entries()]
    .map(([videoId, stats]) => ({
      video_id: videoId,
      title: videoMap.get(videoId)?.title ?? 'فيديو محذوف',
      creator: videoMap.get(videoId)?.creator ?? 'مستخدم',
      impressions: stats.impressions,
      revenue: stats.revenue,
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);
}

// Get user rewards
export async function getUserRewards(userId: string): Promise<UserReward[]> {
  const { data } = await supabase
    .from('user_rewards')
    .select('*')
    .eq('user_id', userId)
    .order('granted_at', { ascending: false });
  return (data || []) as UserReward[];
}

// Grant a reward to a user (owner-only)
export async function grantReward(
  userId: string,
  rewardType: UserReward['reward_type'],
  rewardValue: string = '',
): Promise<boolean> {
  const { error } = await supabase.from('user_rewards').insert({
    user_id: userId,
    reward_type: rewardType,
    reward_value: rewardValue,
  });
  return !error;
}

// Check if interstitial was shown today (frequency capping)
export function shouldShowInterstitial(): boolean {
  const last = localStorage.getItem('noortok_interstitial_date');
  const today = new Date().toDateString();
  return last !== today;
}

// Mark interstitial as shown today
export function markInterstitialShown(): void {
  localStorage.setItem('noortok_interstitial_date', new Date().toDateString());
}

// Generate CSV from revenue data
export function generateRevenueCSV(summary: AdRevenueSummary, topVideos: TopEarningVideo[]): string {
  const rows = [
    ['Metric', 'Value'],
    ['Total Revenue (FCFA)', summary.totalRevenue.toString()],
    ['Today Revenue (FCFA)', summary.todayRevenue.toString()],
    ['Month Revenue (FCFA)', summary.monthRevenue.toString()],
    ['Total Impressions', summary.totalImpressions.toString()],
    ['Today Impressions', summary.todayImpressions.toString()],
    ['Total Clicks', summary.totalClicks.toString()],
    ['Today Clicks', summary.todayClicks.toString()],
    ['eCPM (FCFA)', summary.eCPM.toFixed(2)],
    [],
    ['Top Earning Videos'],
    ['Video Title', 'Creator', 'Impressions', 'Revenue (FCFA)'],
    ...topVideos.map((v) => [v.title, v.creator, v.impressions.toString(), v.revenue.toString()]),
  ];
  return rows.map((r) => r.join(',')).join('\n');
}

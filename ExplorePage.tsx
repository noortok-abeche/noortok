import { useState, useEffect, useCallback } from 'react';
import { Search, TrendingUp, Flame, Users, Hash, ArrowLeft, Play, Heart } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Video } from '@/lib/types';
import { VideoFeed } from '@/components/VideoFeed';
import { CommentsDrawer } from '@/components/CommentsDrawer';

interface ExplorePageProps {
  onBack: () => void;
  onOpenVideo: (video: Video) => void;
  onOpenSearch: () => void;
  onOpenProfile?: (userId: string) => void;
  isGuest?: boolean;
  onGuestAction?: () => void;
}

interface PopularCreator {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  video_count: number;
  total_likes: number;
}

interface TrendingTag {
  tag: string;
  count: number;
}

function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

export function ExplorePage({ onBack, onOpenVideo, onOpenSearch, onOpenProfile, isGuest = false, onGuestAction }: ExplorePageProps) {
  const [tab, setTab] = useState<'trending' | 'creators' | 'tags'>('trending');
  const [trendingVideos, setTrendingVideos] = useState<Video[]>([]);
  const [creators, setCreators] = useState<PopularCreator[]>([]);
  const [tags, setTags] = useState<TrendingTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedVideo, setFeedVideo] = useState<Video | null>(null);
  const [feedCommentsVideo, setFeedCommentsVideo] = useState<Video | null>(null);

  const loadTrending = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('videos')
      .select('*')
      .eq('status', 'approved')
      .order('views_count', { ascending: false })
      .limit(20);
    setTrendingVideos((data as Video[]) || []);
    setLoading(false);
  }, []);

  const loadCreators = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('videos')
      .select('user_id, creator, likes_count')
      .eq('status', 'approved')
      .not('user_id', 'is', null);
    if (data && data.length > 0) {
      const stats = new Map<string, { name: string; count: number; likes: number }>();
      data.forEach((v: { user_id: string | null; creator: string; likes_count: number }) => {
        if (!v.user_id) return;
        const existing = stats.get(v.user_id);
        if (existing) {
          existing.count++;
          existing.likes += v.likes_count ?? 0;
        } else {
          stats.set(v.user_id, { name: v.creator ?? 'مستخدم', count: 1, likes: v.likes_count ?? 0 });
        }
      });
      const creatorIds = [...stats.keys()];
      const { data: profiles } = await supabase
        .from('public_profiles')
        .select('user_id, display_name, avatar_url')
        .in('user_id', creatorIds);
      const profileMap = new Map<string, { display_name: string; avatar_url: string | null }>();
      (profiles || []).forEach((p: { user_id: string; display_name: string; avatar_url: string | null }) => {
        profileMap.set(p.user_id, { display_name: p.display_name, avatar_url: p.avatar_url });
      });
      const sorted = [...stats.entries()]
        .map(([uid, s]) => ({
          user_id: uid,
          display_name: profileMap.get(uid)?.display_name ?? s.name,
          avatar_url: profileMap.get(uid)?.avatar_url ?? null,
          video_count: s.count,
          total_likes: s.likes,
        }))
        .sort((a, b) => b.total_likes - a.total_likes)
        .slice(0, 20);
      setCreators(sorted);
    }
    setLoading(false);
  }, []);

  const loadTags = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('videos')
      .select('category')
      .eq('status', 'approved');
    if (data && data.length > 0) {
      const counts = new Map<string, number>();
      data.forEach((v: { category: string }) => {
        const cat = v.category || 'عام';
        counts.set(cat, (counts.get(cat) ?? 0) + 1);
      });
      const sorted = [...counts.entries()]
        .map(([tag, count]) => ({ tag, count }))
        .sort((a, b) => b.count - a.count);
      setTags(sorted);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (tab === 'trending') loadTrending();
    else if (tab === 'creators') loadCreators();
    else loadTags();
  }, [tab, loadTrending, loadCreators, loadTags]);

  if (feedVideo) {
    return (
      <div className="absolute inset-0 bg-black">
        <VideoFeed
          videos={[feedVideo]}
          onOpenComments={(v) => setFeedCommentsVideo(v)}
          isGuest={isGuest}
          onGuestAction={onGuestAction}
          active
        />
        <button
          onClick={() => setFeedVideo(null)}
          className="absolute top-4 left-4 z-30 w-9 h-9 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center active:scale-90"
        >
          <ArrowLeft className="w-5 h-5 text-white" />
        </button>
        <CommentsDrawer
          video={feedCommentsVideo}
          onClose={() => setFeedCommentsVideo(null)}
          isGuest={isGuest}
        />
      </div>
    );
  }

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
        <h1 className="text-white text-lg font-bold flex-1">الاستكشاف</h1>
        <button
          onClick={onOpenSearch}
          className="w-9 h-9 rounded-full bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform"
        >
          <Search className="w-5 h-5 text-white" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-neutral-800 shrink-0">
        {[
          { key: 'trending' as const, label: 'الرائج', icon: Flame },
          { key: 'creators' as const, label: 'المبدعون', icon: Users },
          { key: 'tags' as const, label: 'الوسوم', icon: Hash },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold transition-all ${
              tab === key
                ? 'bg-white text-black'
                : 'bg-neutral-800 text-white/60'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
          </div>
        ) : tab === 'trending' ? (
          <div className="grid grid-cols-2 gap-1 p-1">
            {trendingVideos.length === 0 ? (
              <div className="col-span-2 text-center py-20 text-white/40">
                <TrendingUp className="w-10 h-10 mx-auto mb-3 opacity-50" />
                <p className="text-sm">لا توجد فيديوهات رائجة بعد</p>
              </div>
            ) : (
              trendingVideos.map((video) => (
                <button
                  key={video.id}
                  onClick={() => onOpenVideo(video)}
                  className="relative aspect-[9/16] rounded-lg overflow-hidden bg-neutral-800 active:scale-95 transition-transform"
                >
                  <img
                    src={video.poster_url || video.image_url}
                    alt={video.title}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <div className="absolute bottom-2 left-2 right-2">
                    <p className="text-white text-xs font-medium truncate">{video.title}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="flex items-center gap-1 text-white/80 text-[10px]">
                        <Play className="w-2.5 h-2.5 fill-white" />
                        {formatCount(video.views_count)}
                      </span>
                      <span className="flex items-center gap-1 text-white/80 text-[10px]">
                        <Heart className="w-2.5 h-2.5 fill-white" />
                        {formatCount(video.likes_count)}
                      </span>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        ) : tab === 'creators' ? (
          <div className="p-4 space-y-3">
            {creators.length === 0 ? (
              <div className="text-center py-20 text-white/40">
                <Users className="w-10 h-10 mx-auto mb-3 opacity-50" />
                <p className="text-sm">لا يوجد مبدعون بعد</p>
              </div>
            ) : (
              creators.map((creator, idx) => (
                <button
                  key={creator.user_id}
                  onClick={() => onOpenProfile?.(creator.user_id)}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-neutral-900 active:scale-95 transition-transform text-right"
                >
                  <span className="text-white/40 text-sm font-bold w-6 text-center">{idx + 1}</span>
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-neutral-600 to-neutral-800 flex items-center justify-center overflow-hidden shrink-0">
                    {creator.avatar_url ? (
                      <img src={creator.avatar_url} alt={creator.display_name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-white font-bold text-lg">{creator.display_name.charAt(0)}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-bold truncate">{creator.display_name}</p>
                    <div className="flex items-center gap-3 text-white/50 text-xs mt-0.5">
                      <span>{creator.video_count} فيديو</span>
                      <span className="flex items-center gap-1">
                        <Heart className="w-3 h-3" />
                        {formatCount(creator.total_likes)}
                      </span>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        ) : (
          <div className="p-4 flex flex-wrap gap-2">
            {tags.length === 0 ? (
              <div className="w-full text-center py-20 text-white/40">
                <Hash className="w-10 h-10 mx-auto mb-3 opacity-50" />
                <p className="text-sm">لا توجد وسوم بعد</p>
              </div>
            ) : (
              tags.map((t, idx) => (
                <button
                  key={t.tag}
                  onClick={onOpenSearch}
                  className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-neutral-900 active:scale-95 transition-transform text-right"
                >
                  <span className="text-white/40 text-xs font-bold">{idx + 1}</span>
                  <div className="text-right">
                    <p className="text-white text-sm font-bold">#{t.tag}</p>
                    <p className="text-white/50 text-xs">{t.count} فيديو</p>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

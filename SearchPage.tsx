import { useState, useCallback } from 'react';
import { ArrowLeft, Search, Users, Video as VideoIcon, Hash, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Video } from '@/lib/types';

interface SearchPageProps {
  onBack: () => void;
  onOpenVideo: (video: Video) => void;
  onOpenProfile?: (userId: string) => void;
}

interface SearchResult {
  users: { user_id: string; display_name: string; avatar_url: string | null; bio: string | null }[];
  videos: Video[];
  tags: { category: string; count: number }[];
}

function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

export function SearchPage({ onBack, onOpenVideo, onOpenProfile }: SearchPageProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult>({ users: [], videos: [], tags: [] });
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const doSearch = useCallback(async (q: string) => {
    if (!q.trim()) {
      setResults({ users: [], videos: [], tags: [] });
      setHasSearched(false);
      return;
    }
    setLoading(true);
    setHasSearched(true);
    const term = q.trim();

    const [usersRes, videosRes, tagsRes] = await Promise.all([
      supabase
        .from('public_profiles')
        .select('user_id, display_name, avatar_url, bio')
        .ilike('display_name', `%${term}%`)
        .limit(10),
      supabase
        .from('videos')
        .select('*')
        .eq('status', 'approved')
        .or(`title.ilike.%${term}%,creator.ilike.%${term}%,category.ilike.%${term}%`)
        .order('views_count', { ascending: false })
        .limit(20),
      supabase
        .from('videos')
        .select('category')
        .eq('status', 'approved')
        .ilike('category', `%${term}%`),
    ]);

    const tagCounts = new Map<string, number>();
    (tagsRes.data || []).forEach((v: { category: string }) => {
      const cat = v.category || 'عام';
      tagCounts.set(cat, (tagCounts.get(cat) ?? 0) + 1);
    });

    setResults({
      users: (usersRes.data as SearchResult['users']) || [],
      videos: (videosRes.data as Video[]) || [],
      tags: [...tagCounts.entries()].map(([category, count]) => ({ category, count })).slice(0, 10),
    });
    setLoading(false);
  }, []);

  return (
    <div className="absolute inset-0 bg-neutral-950 flex flex-col" dir="rtl">
      {/* Search header */}
      <div className="flex items-center gap-3 px-4 pt-5 pb-3 border-b border-neutral-800 shrink-0">
        <button
          onClick={onBack}
          className="w-9 h-9 rounded-full bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform shrink-0"
        >
          <ArrowLeft className="w-5 h-5 text-white" />
        </button>
        <div className="flex-1 relative">
          <div className="flex items-center bg-neutral-800 rounded-full px-4 py-2.5">
            <Search className="w-4 h-4 text-white/40 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                doSearch(e.target.value);
              }}
              placeholder="ابحث عن مستخدمين، فيديوهات، وسوم..."
              className="flex-1 bg-transparent text-white text-sm outline-none placeholder:text-white/40 mr-2"
              autoFocus
            />
            {query && (
              <button
                onClick={() => { setQuery(''); setResults({ users: [], videos: [], tags: [] }); setHasSearched(false); }}
                className="shrink-0"
              >
                <X className="w-4 h-4 text-white/40" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto">
        {!hasSearched ? (
          <div className="flex flex-col items-center justify-center py-20 text-white/40">
            <Search className="w-12 h-12 mb-4 opacity-30" />
            <p className="text-sm">ابدأ الكتابة للبحث</p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
          </div>
        ) : results.users.length === 0 && results.videos.length === 0 && results.tags.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-white/40">
            <p className="text-sm">لا توجد نتائج لـ "{query}"</p>
          </div>
        ) : (
          <div className="pb-4">
            {/* Users */}
            {results.users.length > 0 && (
              <div className="p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Users className="w-4 h-4 text-white/60" />
                  <h3 className="text-white/60 text-xs font-bold uppercase">مستخدمون</h3>
                </div>
                <div className="space-y-2">
                  {results.users.map((user) => (
                    <button
                      key={user.user_id}
                      onClick={() => onOpenProfile?.(user.user_id)}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-neutral-900 transition-colors text-right"
                    >
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-neutral-600 to-neutral-800 flex items-center justify-center overflow-hidden shrink-0">
                        {user.avatar_url ? (
                          <img src={user.avatar_url} alt={user.display_name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-white font-bold">{user.display_name.charAt(0)}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm font-bold truncate">{user.display_name}</p>
                        {user.bio && <p className="text-white/50 text-xs truncate">{user.bio}</p>}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Tags */}
            {results.tags.length > 0 && (
              <div className="px-4 pb-2">
                <div className="flex items-center gap-2 mb-3">
                  <Hash className="w-4 h-4 text-white/60" />
                  <h3 className="text-white/60 text-xs font-bold uppercase">وسوم</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  {results.tags.map((tag) => (
                    <button
                      key={tag.category}
                      onClick={() => { setQuery(tag.category); void doSearch(tag.category); }}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-neutral-900 active:scale-95 transition-transform"
                    >
                      <Hash className="w-3 h-3 text-white/40" />
                      <span className="text-white text-sm font-medium">{tag.category}</span>
                      <span className="text-white/40 text-xs">{tag.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Videos */}
            {results.videos.length > 0 && (
              <div className="p-4">
                <div className="flex items-center gap-2 mb-3">
                  <VideoIcon className="w-4 h-4 text-white/60" />
                  <h3 className="text-white/60 text-xs font-bold uppercase">فيديوهات</h3>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {results.videos.map((video) => (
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
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                      <div className="absolute bottom-1 left-1 right-1">
                        <p className="text-white text-[10px] font-medium truncate">{video.title}</p>
                        <p className="text-white/70 text-[9px]">{formatCount(video.views_count)} مشاهدة</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

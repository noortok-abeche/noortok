import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, FlatList, Image, TouchableOpacity, StyleSheet, ActivityIndicator, useWindowDimensions, ViewabilityConfig } from 'react-native';
import { Play, Heart, MessageCircle, Share, Music } from '@/components/Icons';
import { supabase } from '@/lib/supabase';
import type { Video } from '@/lib/types';
import { NativeAdCard } from '@/components/NativeAdCard';

const PINK = '#FE2C55';
const AD_INTERVAL = 4;

type FeedItem =
  | { type: 'video'; video: Video }
  | { type: 'ad'; key: string };

const demoVideos: Video[] = [
  {
    id: 'demo-1', title: 'Une nouvelle journée commence au Tchad', creator: '@noortok',
    image_url: 'https://images.pexels.com/photos/37863216/pexels-photo-37863216.jpeg?auto=compress&cs=tinysrgb&h=1200&w=800', category: 'Pour toi',
    video_url: null, poster_url: null, status: 'approved',
    likes_count: 12400, comments_count: 318, views_count: 82000, reports_count: 0, created_at: '2026-10-08T10:00:00Z',
  },
  {
    id: 'demo-2', title: 'Les traditions qui nous rapprochent', creator: '@amina.tchad',
    image_url: 'https://images.pexels.com/photos/17077447/pexels-photo-17077447.jpeg?auto=compress&cs=tinysrgb&h=1200&w=800', category: 'Culture',
    video_url: null, poster_url: null, status: 'approved',
    likes_count: 9800, comments_count: 204, views_count: 61000, reports_count: 0, created_at: '2026-10-08T09:00:00Z',
  },
  {
    id: 'demo-3', title: 'Au rythme de notre musique', creator: '@ibrahim.music',
    image_url: 'https://images.pexels.com/photos/29938456/pexels-photo-29938456.jpeg?auto=compress&cs=tinysrgb&h=1200&w=800', category: 'Musique',
    video_url: null, poster_url: null, status: 'approved',
    likes_count: 18700, comments_count: 462, views_count: 104000, reports_count: 0, created_at: '2026-10-08T08:00:00Z',
  },
  {
    id: 'demo-4', title: 'Beauté et élégance africaine', creator: '@fatima.style',
    image_url: 'https://images.pexels.com/photos/30912652/pexels-photo-30912652.jpeg?auto=compress&cs=tinysrgb&h=1200&w=800', category: 'Style',
    video_url: null, poster_url: null, status: 'approved',
    likes_count: 7600, comments_count: 176, views_count: 47000, reports_count: 0, created_at: '2026-10-08T07:00:00Z',
  },
];

type FeedScreenProps = {
  isGuest: boolean;
  onOpenProfile: () => void;
  onGuestAction: () => void;
};

export function FeedScreen({ isGuest, onOpenProfile, onGuestAction }: FeedScreenProps) {
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const { height } = useWindowDimensions();
  const listRef = useRef<FlatList<FeedItem>>(null);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('get_recommended_videos', { p_user_id: null as string | null, p_limit: 20 });
    if (!error && data && data.length > 0) {
      setVideos(data as Video[]);
    } else {
      setVideos(demoVideos);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadVideos(); }, [loadVideos]);

  const items: FeedItem[] = [];
  videos.forEach((video, i) => {
    items.push({ type: 'video', video });
    if ((i + 1) % AD_INTERVAL === 0) items.push({ type: 'ad', key: `ad-${i}` });
  });

  const viewabilityConfig: ViewabilityConfig = { itemVisiblePercentThreshold: 60 };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { height }]}>
        <ActivityIndicator size="large" color="#FF7A00" />
      </View>
    );
  }

  const renderItem = ({ item }: { item: FeedItem }) => {
    if (item.type === 'ad') return <NativeAdCard />;
    const video = item.video;
    return (
      <View style={[styles.videoContainer, { height }]}>
        {video.image_url ? (
          <Image source={{ uri: video.image_url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : null}
        <View style={styles.overlay} />

        <View style={styles.rightActions}>
          <TouchableOpacity style={styles.actionButton} onPress={isGuest ? onGuestAction : undefined}>
            <View style={styles.actionCircle}>
              <Heart color="#fff" size={30} />
            </View>
            <Text style={styles.actionLabel}>{formatCount(video.likes_count)}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={isGuest ? onGuestAction : undefined}>
            <View style={styles.actionCircle}>
              <MessageCircle color="#fff" size={30} />
            </View>
            <Text style={styles.actionLabel}>{formatCount(video.comments_count)}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton}>
            <View style={styles.actionCircle}>
              <Share color="#fff" size={28} />
            </View>
            <Text style={styles.actionLabel}>مشاركة</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.bottomInfo}>
          <Text style={styles.creator}>{video.creator}</Text>
          <Text style={styles.title} numberOfLines={2}>{video.title}</Text>
          <View style={styles.soundRow}>
            <Music color="#fff" size={14} />
            <Text style={styles.soundText}>الصوت الأصلي</Text>
          </View>
        </View>

        <View style={styles.playHint}>
          <Play color="#fff" size={48} fill="#fff" />
        </View>
      </View>
    );
  };

  return (
    <View style={styles.feedContainer}>
      <FlatList
        ref={listRef}
        data={items}
        renderItem={renderItem}
        keyExtractor={(item) => item.type === 'video' ? item.video.id : item.key}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        viewabilityConfig={viewabilityConfig}
        initialNumToRender={2}
        windowSize={4}
      />
    </View>
  );
}

function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

const styles = StyleSheet.create({
  feedContainer: { flex: 1, backgroundColor: '#000' },
  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  videoContainer: { flex: 1, backgroundColor: '#000' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' },
  rightActions: {
    position: 'absolute',
    right: 10,
    bottom: 110,
    alignItems: 'center',
    gap: 18,
  },
  actionButton: { alignItems: 'center', gap: 4 },
  actionCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { color: '#fff', fontSize: 12, fontWeight: '700' },
  bottomInfo: {
    position: 'absolute',
    left: 12,
    right: 70,
    bottom: 90,
    writingDirection: 'rtl',
  },
  creator: { color: '#fff', fontSize: 16, fontWeight: '800', marginBottom: 6 },
  title: { color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '600', lineHeight: 20 },
  soundRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  soundText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  playHint: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.6,
  },
});

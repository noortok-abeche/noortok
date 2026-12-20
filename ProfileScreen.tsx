import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { Settings, LogOut, Wallet, Users, Award, FileText } from '@/components/Icons';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type ProfileScreenProps = {
  onBack: () => void;
  onSignOut: () => void;
};

export function ProfileScreen({ onBack, onSignOut }: ProfileScreenProps) {
  const { session, profile } = useAuth();
  const [videoCount, setVideoCount] = useState(0);
  const [followers, setFollowers] = useState(0);
  const [following, setFollowing] = useState(0);
  const [loading, setLoading] = useState(true);

  const displayName = profile?.display_name ?? 'مستخدم';
  const avatarUrl = profile?.avatar_url;
  const bio = profile?.bio ?? '';

  const loadStats = useCallback(async () => {
    if (!session) return;
    const userId = session.user.id;
    const [videosRes, followersRes, followingRes] = await Promise.all([
      supabase.from('videos').select('id', { count: 'exact', head: true }).eq('user_id', userId),
      supabase.from('follows').select('id', { count: 'exact', head: true }).eq('following_id', userId),
      supabase.from('follows').select('id', { count: 'exact', head: true }).eq('follower_id', userId),
    ]);
    setVideoCount(videosRes.count ?? 0);
    setFollowers(followersRes.count ?? 0);
    setFollowing(followingRes.count ?? 0);
    setLoading(false);
  }, [session]);

  useEffect(() => { loadStats(); }, [loadStats]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Text style={styles.backText}>رجوع</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>الملف الشخصي</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.profileSection}>
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitial}>{displayName.charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <Text style={styles.displayName}>{displayName}</Text>
          {bio ? <Text style={styles.bio}>{bio}</Text> : null}
        </View>

        <View style={styles.statsRow}>
          <Stat label="الفيديوهات" value={loading ? '…' : formatCount(videoCount)} />
          <View style={styles.statDivider} />
          <Stat label="المتابعون" value={loading ? '…' : formatCount(followers)} />
          <View style={styles.statDivider} />
          <Stat label="المتابَعون" value={loading ? '…' : formatCount(following)} />
        </View>

        {loading ? <ActivityIndicator color="#FF7A00" style={{ marginTop: 24 }} /> : null}

        <View style={styles.menuList}>
          <MenuItem icon={Wallet} label="المحفظة" onPress={() => {}} />
          <MenuItem icon={Users} label="المتابعون والمتابَعون" onPress={() => {}} />
          <MenuItem icon={Award} label="المكافآت" onPress={() => {}} />
          <MenuItem icon={Settings} label="الإعدادات" onPress={() => {}} />
          <MenuItem icon={FileText} label="الشروط والأحكام" onPress={() => {}} />
        </View>

        <TouchableOpacity style={styles.signOutButton} onPress={onSignOut}>
          <LogOut size={20} color="#fff" />
          <Text style={styles.signOutText}>تسجيل الخروج</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statItem}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function MenuItem({ icon: Icon, label, onPress }: { icon: (p: { size?: number; color?: string }) => ReactElement; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.menuItem} onPress={onPress} activeOpacity={0.7}>
      <Icon size={22} color="#FF7A00" />
      <Text style={styles.menuLabel}>{label}</Text>
      <Text style={styles.menuChevron}>›</Text>
    </TouchableOpacity>
  );
}

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 54,
    paddingBottom: 12,
    backgroundColor: '#0d0d0d',
  },
  backText: { color: '#FF7A00', fontSize: 16, fontWeight: '700' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  profileSection: { alignItems: 'center', paddingTop: 24, paddingBottom: 8 },
  avatar: { width: 92, height: 92, borderRadius: 46, backgroundColor: '#222' },
  avatarPlaceholder: {
    width: 92, height: 92, borderRadius: 46,
    backgroundColor: '#FF7A00',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarInitial: { color: '#fff', fontSize: 36, fontWeight: '900' },
  displayName: { color: '#fff', fontSize: 20, fontWeight: '800', marginTop: 14 },
  bio: { color: '#aaa', fontSize: 14, marginTop: 6, textAlign: 'center', writingDirection: 'rtl' },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 22,
    gap: 8,
  },
  statItem: { alignItems: 'center', paddingHorizontal: 14 },
  statValue: { color: '#fff', fontSize: 18, fontWeight: '800' },
  statLabel: { color: '#999', fontSize: 13, fontWeight: '600', marginTop: 2 },
  statDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.12)' },
  menuList: { marginTop: 8, backgroundColor: '#0d0d0d', borderRadius: 16, overflow: 'hidden' },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  menuLabel: { color: '#fff', fontSize: 16, fontWeight: '600', flex: 1, writingDirection: 'rtl' },
  menuChevron: { color: '#555', fontSize: 22, fontWeight: '700' },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#FE2C55',
    borderRadius: 30,
    paddingVertical: 14,
    marginTop: 28,
  },
  signOutText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});

import { useState } from 'react';
import { View, TouchableOpacity, StyleSheet, Text } from 'react-native';
import { Home, Search, Plus, MessageCircle, User } from '@/components/Icons';

export type Tab = 'feed' | 'explore' | 'create' | 'inbox' | 'profile';

type BottomNavProps = {
  active: Tab;
  onNavigate: (tab: Tab) => void;
  onCreate: () => void;
  inboxBadge?: number;
};

export function BottomNav({ active, onNavigate, onCreate, inboxBadge = 0 }: BottomNavProps) {
  return (
    <View style={styles.container}>
      <TabButton icon={Home} label="الرئيسية" active={active === 'feed'} onPress={() => onNavigate('feed')} />
      <TabButton icon={Search} label="استكشاف" active={active === 'explore'} onPress={() => onNavigate('explore')} />

      <TouchableOpacity style={styles.createButton} onPress={onCreate} activeOpacity={0.85}>
        <Plus color="#fff" size={28} />
      </TouchableOpacity>

      <TabButton icon={MessageCircle} label="الرسائل" active={active === 'inbox'} onPress={() => onNavigate('inbox')} badge={inboxBadge} />
      <TabButton icon={User} label="حسابي" active={active === 'profile'} onPress={() => onNavigate('profile')} />
    </View>
  );
}

function TabButton({
  icon: Icon, label, active, onPress, badge,
}: { icon: typeof Home; label: string; active: boolean; onPress: () => void; badge?: number }) {
  return (
    <TouchableOpacity style={styles.tabButton} onPress={onPress} activeOpacity={0.7}>
      <View>
        <Icon color={active ? '#FF7A00' : '#888'} size={24} strokeWidth={active ? 2.6 : 2} />
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.tabLabel, { color: active ? '#FF7A00' : '#888' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#0a0a0a',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.08)',
    paddingBottom: 8,
    paddingTop: 8,
  },
  tabButton: { flex: 1, alignItems: 'center', gap: 3 },
  tabLabel: { fontSize: 10, fontWeight: '700' },
  createButton: {
    width: 44, height: 30, borderRadius: 8,
    backgroundColor: '#FF7A00',
    alignItems: 'center', justifyContent: 'center',
    marginTop: 4, marginHorizontal: 6,
  },
  badge: {
    position: 'absolute', right: -10, top: -4,
    backgroundColor: '#FE2C55', borderRadius: 9,
    minWidth: 18, height: 18, paddingHorizontal: 4,
    alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});

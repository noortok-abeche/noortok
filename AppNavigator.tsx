import { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useAuth } from '@/lib/auth';
import { LoginScreen } from '@/screens/LoginScreen';
import { FeedScreen } from '@/screens/FeedScreen';
import { ProfileScreen } from '@/screens/ProfileScreen';
import { BottomNav, type Tab } from '@/components/BottomNav';

export function AppNavigator() {
  const { session, loading, signOut } = useAuth();
  const [tab, setTab] = useState<Tab>('feed');
  const [showLogin, setShowLogin] = useState(false);

  if (loading) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingText}>NoorTok</Text>
      </View>
    );
  }

  const isGuest = !session;

  if (showLogin || (!isGuest && !session)) {
    return <LoginScreen onAuthenticated={() => setShowLogin(false)} />;
  }

  const handleNavigate = (next: Tab) => {
    if (isGuest && (next === 'profile' || next === 'inbox')) {
      setShowLogin(true);
      return;
    }
    setTab(next);
  };

  const handleCreate = () => {
    if (isGuest) { setShowLogin(true); return; }
    // TODO: open camera screen (Phase 2)
  };

  return (
    <View style={styles.app}>
      <View style={styles.content}>
        {tab === 'feed' && (
          <FeedScreen
            isGuest={isGuest}
            onOpenProfile={() => handleNavigate('profile')}
            onGuestAction={() => setShowLogin(true)}
          />
        )}
        {tab === 'explore' && (
          <View style={styles.placeholder}>
            <Text style={styles.placeholderText}>استكشاف — قريباً</Text>
          </View>
        )}
        {tab === 'inbox' && (
          <View style={styles.placeholder}>
            <Text style={styles.placeholderText}>الرسائل — قريباً</Text>
          </View>
        )}
        {tab === 'profile' && !isGuest && (
          <ProfileScreen
            onBack={() => setTab('feed')}
            onSignOut={async () => { await signOut(); setTab('feed'); }}
          />
        )}
      </View>

      <BottomNav
        active={tab}
        onNavigate={handleNavigate}
        onCreate={handleCreate}
        inboxBadge={0}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#FF7A00', fontSize: 32, fontWeight: '900' },
  app: { flex: 1, backgroundColor: '#000' },
  content: { flex: 1 },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  placeholderText: { color: '#888', fontSize: 16, fontWeight: '700' },
});

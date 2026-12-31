import { useState, useEffect, useCallback } from 'react';
import { Settings, RefreshCw, LogOut, Sparkles, Home as HomeIcon, Grid3x3, Search, Clapperboard } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { Video } from '@/lib/types';
import { VideoFeed } from '@/components/VideoFeed';
import { CommentsDrawer } from '@/components/CommentsDrawer';
import { CEOPanel } from '@/components/CEOPanel';
import { LoginScreen } from '@/components/LoginScreen';
import { WalletPage } from '@/components/WalletPage';
import { ProfilePage } from '@/components/ProfilePage';
import { UserProfilePage } from '@/components/UserProfilePage';
import { MenuScreen } from '@/components/MenuScreen';
import { AdvertiserPortal } from '@/components/AdvertiserPortal';
import { AdsAdminPanel } from '@/components/AdsAdminPanel';
import { BottomNav, type TabView } from '@/components/BottomNav';
import { GuestAuthPrompt } from '@/components/GuestAuthPrompt';
import { CameraScreen } from '@/components/CameraScreen';
import { PostPreview } from '@/components/PostPreview';
import { FollowingPage } from '@/components/FollowingPage';
import { AdminRevenueDashboard } from '@/components/AdminRevenueDashboard';
import { TermsPage } from '@/components/TermsPage';
import { PrivacyPage } from '@/components/PrivacyPage';
import { SettingsPage } from '@/components/SettingsPage';
import { UserRewards } from '@/components/UserRewards';
import { ExplorePage } from '@/components/ExplorePage';
import { SearchPage } from '@/components/SearchPage';
import { NotificationsPage } from '@/components/NotificationsPage';
import { LiveTV } from '@/components/LiveTV';
import { LiveStreamPanel } from '@/components/LiveStreamPanel';
import { SoundPage, type SoundTarget } from '@/components/SoundPage';
import { RemixRecorder, type RemixMode } from '@/components/RemixRecorder';
import type { Sound } from '@/lib/sounds';
import { acquireStream, releaseStream } from '@/lib/camera-cache';
import { getFollowNotifications, notifyFollowersOfNewVideo } from '@/lib/follow';
import { countUnreadMessages, fetchPartners, type ChatPartner } from '@/lib/messages';

type View = 'feed' | 'ceo' | 'wallet' | 'profile' | 'menu' | 'inbox' | 'advertiser' | 'adsadmin' | 'video' | 'following' | 'revenue' | 'terms' | 'privacy' | 'settings' | 'rewards' | 'livetv' | 'explore' | 'search' | 'notifications';

function parseVideoIdFromPath(): string | null {
  const path = window.location.pathname;
  const match = path.match(/^\/video\/(.+)$/);
  if (match) return match[1];
  return null;
}

function App() {
  const { session, profile, wallet, isAdmin, loading: authLoading, signOut, isNewUser } = useAuth();
  const [view, setView] = useState<View>('feed');
  const [liveStart, setLiveStart] = useState<{ title: string; id: number } | null>(null);
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentsVideo, setCommentsVideo] = useState<Video | null>(null);
  const [uploadToast, setUploadToast] = useState(false);
  const [welcomeToast, setWelcomeToast] = useState(false);
  const [guestPopup, setGuestPopup] = useState(false);
  const [loginMode, setLoginMode] = useState<'signup' | 'signin'>('signup');
  const [showLogin, setShowLogin] = useState(false);
  const [focusVideoId, setFocusVideoId] = useState<string | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [cameraFile, setCameraFile] = useState<File | null>(null);
  const [cameraSound, setCameraSound] = useState<Sound | null>(null);
  const [postSound, setPostSound] = useState<Sound | null>(null);
  const [soundTarget, setSoundTarget] = useState<SoundTarget | null>(null);
  const [remixSource, setRemixSource] = useState<{ video: Video; mode: RemixMode } | null>(null);
  const [postRemix, setPostRemix] = useState<{ of: string; type: RemixMode } | null>(null);
  const [followNotifToast, setFollowNotifToast] = useState<string | null>(null);
  const [showTerms, setShowTerms] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [chatWith, setChatWith] = useState<ChatPartner | null>(null);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [storiesVersion, setStoriesVersion] = useState(0);
  const [viewedUser, setViewedUser] = useState<{ id: string; returnTo: View } | null>(null);
  const [searchReturnTo, setSearchReturnTo] = useState<View>('explore');

  const isGuest = !session && !authLoading;

  useEffect(() => {
    if (isNewUser && session) {
      setWelcomeToast(true);
      const timer = setTimeout(() => setWelcomeToast(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [isNewUser, session]);

  // Legal links from the login screen (terms / privacy)
  useEffect(() => {
    const openTerms = () => { setShowLogin(false); setView('terms'); };
    const openPrivacy = () => { setShowLogin(false); setView('privacy'); };
    window.addEventListener('noortok:show-terms', openTerms);
    window.addEventListener('noortok:show-privacy', openPrivacy);
    return () => {
      window.removeEventListener('noortok:show-terms', openTerms);
      window.removeEventListener('noortok:show-privacy', openPrivacy);
    };
  }, []);

  // Parse URL on mount and on popstate
  useEffect(() => {
    const handleRoute = () => {
      const videoId = parseVideoIdFromPath();
      if (videoId) {
        setFocusVideoId(videoId);
        setView('video');
      } else {
        setView('feed');
        setFocusVideoId(null);
      }
    };
    handleRoute();
    window.addEventListener('popstate', handleRoute);
    return () => window.removeEventListener('popstate', handleRoute);
  }, []);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .rpc('get_recommended_videos', { p_user_id: session?.user.id ?? null, p_limit: 20 });
    if (!error && data && data.length > 0) {
      setVideos(data as Video[]);
    } else {
      setVideos([]);
    }
    setLoading(false);
  }, [session]);

  // Load videos for both guests and logged-in users (public feed)
  useEffect(() => {
    if (!authLoading) loadVideos();
  }, [authLoading, loadVideos]);

  // Preload camera stream on idle so the + button opens instantly
  useEffect(() => {
    if (authLoading) return;
    const preload = () => {
      acquireStream('user', false).catch(() => {});
    };
    if ('requestIdleCallback' in window) {
      const id = (window as unknown as { requestIdleCallback: (cb: () => void) => number }).requestIdleCallback(preload);
      return () => (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(id);
    } else {
      const timer = setTimeout(preload, 2000);
      return () => clearTimeout(timer);
    }
  }, [authLoading]);

  // Poll for new post notifications from followed creators
  useEffect(() => {
    if (!session) return;
    let lastCheck = Date.now();
    const checkNotifs = async () => {
      const notifs = await getFollowNotifications(session.user.id);
      const newOnes = notifs.filter((n) => !n.read && new Date(n.created_at).getTime() > lastCheck);
      if (newOnes.length > 0) {
        setFollowNotifToast(`${newOnes[0].creator_name} نشر فيديو جديد`);
        setTimeout(() => setFollowNotifToast(null), 4000);
      }
      lastCheck = Date.now();
    };
    const interval = setInterval(checkNotifs, 30000);
    return () => clearInterval(interval);
  }, [session]);

  useEffect(() => {
    if (!session) { setUnreadMessages(0); return; }
    const check = () => Promise.all([
      countUnreadMessages(session.user.id),
      supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', session.user.id).eq('read', false),
    ]).then(([messages, notifs]) => setUnreadMessages(messages + (notifs.count ?? 0))).catch(() => {});
    check();
    const interval = setInterval(check, 20000);
    return () => clearInterval(interval);
  }, [session, view]);

  const openUserProfile = (userId: string) => {
    if (session && userId === session.user.id) { setView('profile'); return; }
    setViewedUser({ id: userId, returnTo: view });
  };

  const openChatWith = async (userId: string) => {
    if (!session) { setLoginMode('signup'); setGuestPopup(true); return; }
    if (userId === session.user.id) { setView('profile'); return; }
    const partners = await fetchPartners([userId]);
    setChatWith(partners.get(userId) ?? { user_id: userId, display_name: 'مستخدم', avatar_url: null });
    setView('inbox');
  };

  const handleSignOut = async () => {
    await signOut();
    window.history.pushState({}, '', '/');
  };

  const navigateTo = (v: View) => {
    // Guests can only access feed and menu
    if (isGuest && (v === 'profile' || v === 'inbox' || v === 'notifications' || v === 'wallet' || v === 'advertiser' || v === 'adsadmin' || v === 'following' || v === 'revenue' || v === 'rewards' || v === 'terms' || v === 'privacy' || v === 'settings')) {
      setLoginMode('signup');
      setGuestPopup(true);
      return;
    }
    setViewedUser(null);
    setView(v);
  };

  const handleGuestUpload = () => {
    setLoginMode('signup');
    setGuestPopup(true);
  };

  const handleGuestAuth = (mode: 'signup' | 'signin') => {
    setLoginMode(mode);
    setGuestPopup(false);
    setShowLogin(true);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-white/20 border-t-emerald-500 rounded-full animate-spin" />
      </div>
    );
  }

  // Show login screen if explicitly requested (from guest popup) or if not guest and no session
  if (showLogin || (!isGuest && !session)) {
    return <LoginScreen onAuthenticated={() => { setShowLogin(false); }} />;
  }

  const isAdminRoute = window.location.pathname === '/admin';
  if (session && isAdmin && (isAdminRoute || view === 'ceo')) {
    return <CEOPanel onExit={() => {
      setView('feed');
      window.history.pushState({}, '/feed');
    }} />;
  }

  if (session && view === 'wallet') {
    return <WalletPage onExit={() => setView('feed')} />;
  }

  const activeTab: TabView = view === 'feed' ? 'feed' : view === 'explore' || view === 'search' ? 'explore' : view === 'inbox' || view === 'notifications' ? 'inbox' : view === 'profile' ? 'profile' : 'feed';

  const displayName = profile?.display_name ?? String(session?.user.user_metadata?.display_name ?? 'مستخدم');



  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden">
      <div className="relative w-full h-full max-w-md mx-auto bg-black overflow-hidden sm:my-4 sm:rounded-3xl sm:border sm:border-neutral-800 sm:h-[calc(100vh-2rem)]">

        {/* Feed view - public for both guests and logged-in users */}
        {(view === 'feed' || view === 'video') && (
          <>
            {/* Top tabs */}
            <div className="absolute left-0 right-0 top-0 z-30 flex items-center justify-center gap-7 bg-gradient-to-b from-black/60 to-transparent px-4 pb-4 pt-[calc(8px+env(safe-area-inset-top))] text-[15px] font-bold">
              {isGuest ? (
                <span className="text-white/80 text-sm font-bold">NoorTok — ضيف</span>
              ) : (
                <>
                  <button
                    onClick={() => { if (isGuest) { setLoginMode('signup'); setGuestPopup(true); } else { setView('following'); } }}
                    className="text-white/60"
                  >
                    Abonnement
                  </button>
                  <button
                    onClick={() => setView('feed')}
                    className="relative text-white after:absolute after:-bottom-2 after:left-1/2 after:h-1 after:w-7 after:-translate-x-1/2 after:rounded-full after:bg-white"
                  >
                    Pour toi
                  </button>
                </>
              )}
              <button onClick={() => { setSearchReturnTo('feed'); setView('search'); }} aria-label="بحث" className="absolute right-3 top-[calc(4px+env(safe-area-inset-top))] p-1.5 text-white active:scale-90 transition-transform drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)]">
                <Search className="h-6 w-6" strokeWidth={2.5} />
              </button>
              <button onClick={loadVideos} aria-label="تحديث" className="absolute right-14 top-[calc(6px+env(safe-area-inset-top))] rounded-full bg-black/30 p-2 text-white active:scale-90">
                <RefreshCw className="h-4 w-4" />
              </button>
              {/* Menu button */}
              {!isGuest && (
                <button onClick={() => setView('menu')} aria-label="القائمة" className="absolute left-4 top-[calc(6px+env(safe-area-inset-top))] rounded-full bg-black/30 p-2 text-white active:scale-90">
                  <Grid3x3 className="h-4 w-4" />
                </button>
              )}
              {/* Back to home button if viewing a specific video */}
              {view === 'video' && (
                <button
                  onClick={() => { setView('feed'); setFocusVideoId(null); window.history.pushState({}, '', '/'); }}
                  className="absolute left-4 top-[calc(6px+env(safe-area-inset-top))] rounded-full bg-black/30 p-2 text-white"
                >
                  <HomeIcon className="h-4 w-4" />
                </button>
              )}
              {session && isAdmin && view !== 'video' && <button onClick={() => setView('ceo')} className="absolute left-4 top-[calc(6px+env(safe-area-inset-top))] rounded-full bg-black/30 p-2 text-white"><Settings className="h-4 w-4" /></button>}
            </div>

            {/* Feed */}
            <div className="absolute inset-0">
              {loading ? (
                <div className="h-full flex items-center justify-center">
                  <div className="w-10 h-10 border-2 border-white/20 border-t-emerald-500 rounded-full animate-spin" />
                </div>
              ) : videos.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-8">
                  <Clapperboard className="h-12 w-12 text-white/25 mb-4" />
                  <p className="text-white font-bold text-base">Aucune vidéo disponible</p>
                  <p className="text-white/50 text-sm mt-1">Reviens plus tard, de nouvelles vidéos arriveront bientôt.</p>
                </div>
              ) : (
                <VideoFeed
                  videos={videos}
                  onOpenComments={(v) => setCommentsVideo(v)}
                  isGuest={isGuest}
                  onGuestAction={() => { setLoginMode('signup'); setGuestPopup(true); }}
                  focusVideoId={focusVideoId ?? undefined}
                  active={!showCamera && !soundTarget && !remixSource && !cameraFile && !viewedUser}
                  onOpenSound={(v) => setSoundTarget(v.sound_id ? { soundId: v.sound_id } : { videoId: v.id })}
                  onRemix={(v, mode) => setRemixSource({ video: v, mode })}
                  onOpenOriginal={(id) => { setFocusVideoId(id); setView('video'); window.history.pushState({}, '', `/video/${id}`); }}
                  onOpenProfile={openUserProfile}
                />
              )}
            </div>

            {/* User info badge - only for logged-in users */}
            {session && view !== 'video' && (
              <div className="absolute top-[calc(48px+env(safe-area-inset-top))] left-3 z-20 flex items-center gap-2" dir="rtl">
                <div className="flex items-center gap-2 bg-black/40 backdrop-blur-md rounded-full px-3 py-1.5">
                  <div className="w-6 h-6 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-white font-bold text-xs">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                  <span className="text-white text-xs font-semibold max-w-[100px] truncate">{displayName}</span>
                  <button onClick={handleSignOut} className="text-white/50 hover:text-white transition-colors">
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Guest sign-in prompt at bottom */}
            {isGuest && view !== 'video' && (
              <div className="absolute bottom-[calc(64px+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-20" dir="rtl">
                <button
                  onClick={() => { setLoginMode('signup'); setGuestPopup(true); }}
                  className="px-6 py-2.5 rounded-full text-white font-bold text-sm active:scale-95 transition-transform"
                  style={{ backgroundColor: '#FE2C55' }}
                >
                  افتح حسابك في NoorTok
                </button>
              </div>
            )}
          </>
        )}

        {/* Menu - accessible to both guests and users */}
        {view === 'menu' && (
          <MenuScreen
            onBack={() => setView('feed')}
            onNavigate={(v) => {
              if (isGuest && v !== 'feed') {
                setLoginMode('signup');
                setGuestPopup(true);
              } else {
                setView(v as View);
              }
            }}
          />
        )}

        {/* Inbox - logged-in only */}
        {session && view === 'inbox' && (
          <NotificationsPage
            key={storiesVersion}
            chatWith={chatWith}
            onChatWithHandled={() => setChatWith(null)}
            onAddStory={() => setShowCamera(true)}
            onBack={() => setView('feed')}
            onOpenVideo={(v) => {
              setCommentsVideo(v);
              setFocusVideoId(v.id);
              setView('video');
            }}
          />
        )}

        {/* Profile - logged-in only */}
        {session && view === 'profile' && (
          <ProfilePage
            onBack={() => setView('feed')}
            onSignOut={handleSignOut}
            onAdsAdmin={() => setView('adsadmin')}
            onWallet={() => setView('wallet')}
            onFollowing={() => setView('following')}
            onFollowers={() => setView('following')}
            onRewards={() => setView('rewards')}
            onRevenue={() => setView('revenue')}
            onTerms={() => setView('terms')}
            onPrivacy={() => setView('privacy')}
            onSettings={() => setView('settings')}
          />
        )}

        {session && view === 'following' && (
          <FollowingPage
            onBack={() => setView('profile')}
            onOpenProfile={(userId) => setViewedUser({ id: userId, returnTo: 'following' })}
          />
        )}

        {session && view === 'revenue' && (
          <AdminRevenueDashboard onBack={() => setView('profile')} />
        )}

        {view === 'terms' && (
          <TermsPage onBack={() => { setView('feed'); window.history.pushState({}, '', '/'); }} />
        )}

        {view === 'privacy' && (
          <PrivacyPage onBack={() => { setView('feed'); window.history.pushState({}, '', '/'); }} />
        )}

        {session && view === 'settings' && (
          <SettingsPage
            onBack={() => setView('profile')}
            onEditProfile={() => {
              setView('profile');
              window.dispatchEvent(new CustomEvent('noortok:open-edit-profile'));
            }}
            onChangePassword={() => {
              setView('profile');
              window.dispatchEvent(new CustomEvent('noortok:open-change-password'));
            }}
            onWallet={() => setView('wallet')}
            onFollowing={() => setView('following')}
            onRewards={() => setView('rewards')}
            onRevenue={() => setView('revenue')}
            onAdsAdmin={() => setView('adsadmin')}
            onTerms={() => setView('terms')}
            onPrivacy={() => setView('privacy')}
            onSignOut={handleSignOut}
            phone={profile?.phone ?? String(session.user.user_metadata?.phone ?? '')}
            email={session.user.email ?? null}
            walletBalance={wallet?.balance ?? 0}
          />
        )}

        {session && view === 'rewards' && (
          <UserRewards onBack={() => setView('profile')} />
        )}

        {session && view === 'advertiser' && (
          <AdvertiserPortal onBack={() => setView('feed')} />
        )}

        {session && view === 'adsadmin' && (
          <AdsAdminPanel onBack={() => setView('profile')} />
        )}

        {view === 'livetv' && (
          <LiveTV onBack={() => setView('menu')} />
        )}

        {/* Explore page */}
        {view === 'explore' && (
          <ExplorePage
            onBack={() => setView('feed')}
            onOpenVideo={(v) => {
              setCommentsVideo(v);
              setFocusVideoId(v.id);
              setView('video');
            }}
            onOpenSearch={() => setView('search')}
            isGuest={isGuest}
            onGuestAction={() => { setLoginMode('signup'); setGuestPopup(true); }}
          />
        )}

        {/* Search page */}
        {view === 'search' && (
          <SearchPage
            onBack={() => { setView(searchReturnTo); setSearchReturnTo('explore'); }}
            onOpenProfile={openUserProfile}
            onOpenVideo={(v) => {
              setCommentsVideo(v);
              setFocusVideoId(v.id);
              setView('video');
            }}
          />
        )}

        {/* Notifications page */}
        {session && view === 'notifications' && (
          <NotificationsPage
            onAddStory={() => setShowCamera(true)}
            onBack={() => setView('feed')}
            onOpenVideo={(v) => {
              setCommentsVideo(v);
              setFocusVideoId(v.id);
              setView('video');
            }}
          />
        )}

        {viewedUser && (
          <UserProfilePage
            key={viewedUser.id}
            userId={viewedUser.id}
            onBack={() => { setView(viewedUser.returnTo); setViewedUser(null); }}
            onMessage={(id) => { setViewedUser(null); openChatWith(id); }}
            onOpenComments={(v) => setCommentsVideo(v)}
            isGuest={isGuest}
            onGuestAction={() => { setLoginMode('signup'); setGuestPopup(true); }}
          />
        )}

        {uploadToast && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl bg-emerald-500 text-white text-sm font-semibold shadow-lg animate-fade-in" dir="rtl">
            تم رفع الفيديو! بانتظار موافقة الإدارة
          </div>
        )}

        {welcomeToast && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 px-6 py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-sm font-bold shadow-xl shadow-emerald-500/40 animate-fade-in max-w-[90%] text-center" dir="rtl">
            <Sparkles className="w-5 h-5 mx-auto mb-1.5" />
            مرحبا بك في NoorTok - أول منصة فيديو حلال من أبيشي
          </div>
        )}

        {followNotifToast && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl bg-[#FE2C55] text-white text-sm font-semibold shadow-lg animate-fade-in max-w-[90%] text-center" dir="rtl">
            {followNotifToast}
          </div>
        )}

      </div>

      {/* Bottom nav - hidden during full-screen recording and video playback */}
      {!showCamera && view !== 'video' && view !== 'search' && (
        <BottomNav
          active={activeTab}
          onNavigate={navigateTo}
          onUpload={isGuest ? handleGuestUpload : () => setShowCamera(true)}
          isGuest={isGuest}
          inboxBadge={unreadMessages}
        />
      )}

      {/* Comments drawer - works for both guests and users */}
      <CommentsDrawer
        video={commentsVideo}
        onClose={() => setCommentsVideo(null)}
        isGuest={isGuest}
        onGuestAuth={handleGuestAuth}
        userId={session?.user.id ?? ''}
        authorName={displayName}
        onCommentAdded={(videoId, newCount) => {
          setVideos((prev) => prev.map((v) => v.id === videoId ? { ...v, comments_count: newCount } : v));
        }}
      />

      {/* Guest auth popup */}
      <GuestAuthPrompt
        open={guestPopup}
        onClose={() => setGuestPopup(false)}
        onSignUp={() => handleGuestAuth('signup')}
        onSignIn={() => handleGuestAuth('signin')}
      />

      {/* Camera screen - TikTok style recording */}
      {soundTarget && !showCamera && (
        <SoundPage
          target={soundTarget}
          isGuest={isGuest}
          onClose={() => setSoundTarget(null)}
          onGuestAction={() => { setSoundTarget(null); setLoginMode('signup'); setGuestPopup(true); }}
          onUseSound={(s) => { setSoundTarget(null); setCameraSound(s); setShowCamera(true); }}
          onOpenVideo={(v) => { setSoundTarget(null); setFocusVideoId(v.id); setView('video'); }}
        />
      )}

      {session && remixSource && (
        <RemixRecorder
          source={remixSource.video}
          mode={remixSource.mode}
          onClose={() => setRemixSource(null)}
          onRecorded={(file) => {
            setPostRemix({ of: remixSource.video.id, type: remixSource.mode });
            setPostSound(null);
            setRemixSource(null);
            setCameraFile(file);
          }}
        />
      )}

      {showCamera && (
        <CameraScreen
          initialSound={cameraSound}
          onClose={() => { setShowCamera(false); setCameraSound(null); }}
          onStartLive={(title) => {
            setShowCamera(false);
            setCameraSound(null);
            setLiveStart({ title, id: Date.now() });
          }}
          onRecorded={(file, sound) => {
            setShowCamera(false);
            setCameraSound(null);
            setPostSound(sound);
            setPostRemix(null);
            setCameraFile(file);
          }}
        />
      )}

      {liveStart && session && (
        <LiveStreamPanel key={liveStart.id} autoStartTitle={liveStart.title} onExit={() => setLiveStart(null)} />
      )}

      {/* Post preview - immediate publish after recording */}
      {session && cameraFile && !showCamera && (
        <PostPreview
          file={cameraFile}
          creatorName={displayName}
          userId={session.user.id}
          soundId={postSound?.id ?? null}
          remix={postRemix}
          onClose={() => { setCameraFile(null); setPostSound(null); setPostRemix(null); }}
          onStoryPublished={() => {
            setCameraFile(null);
            setPostSound(null);
            setPostRemix(null);
            setStoriesVersion((v) => v + 1);
            setView('inbox');
          }}
          onPublished={() => {
            setCameraFile(null);
            setPostSound(null);
            setPostRemix(null);
            setUploadToast(true);
            setTimeout(() => setUploadToast(false), 3000);
            loadVideos();
            setView('feed');
            // Notify followers about the new video
            if (session) {
              // Get the most recently published video by this user
              supabase.from('videos').select('id').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(1).maybeSingle().then(({ data }) => {
                if (data) notifyFollowersOfNewVideo(session.user.id, data.id);
              });
            }
          }}
        />
      )}
    </div>
  );
}

export default App;

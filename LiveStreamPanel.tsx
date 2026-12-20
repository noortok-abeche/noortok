import { useCallback, useEffect, useRef, useState } from 'react';
import AgoraRTC, { type IAgoraRTCClient, type IAgoraRTCRemoteUser, type ICameraVideoTrack, type IMicrophoneAudioTrack, type IRemoteVideoTrack } from 'agora-rtc-sdk-ng';
import { Lottie } from 'lottie-react';
import { Camera, Gift, Loader2, Mic, MicOff, Radio, RefreshCw, Square, Users, Video, VideoOff, WalletCards, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { Wallet } from '@/lib/types';

type LiveRoom = {
  id: string;
  host_user_id: string;
  title: string;
  channel_name: string;
  viewer_count: number;
  started_at: string;
};

type LiveGift = {
  id: string;
  slug: string;
  name: string;
  price_fcfa: number;
  animation_url: string;
};

type GiftBurst = {
  id: string;
  sender: string;
  giftName: string;
  animationUrl: string;
};

interface LiveStreamPanelProps {
  autoStartTitle?: string | null;
  onExit?: () => void;
}

export function LiveStreamPanel({ autoStartTitle = null, onExit }: LiveStreamPanelProps) {
  const standalone = !!autoStartTitle;
  const { session, profile, wallet, refreshWallet } = useAuth();
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [gifts, setGifts] = useState<LiveGift[]>([]);
  const [activeRoom, setActiveRoom] = useState<LiveRoom | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [title, setTitle] = useState('بث مباشر جديد');
  const [isStarting, setIsStarting] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [giftBurst, setGiftBurst] = useState<GiftBurst | null>(null);
  const [showGiftPicker, setShowGiftPicker] = useState(false);
  const [currentWallet, setCurrentWallet] = useState<Wallet | null>(wallet);
  const localVideoRef = useRef<HTMLDivElement>(null);
  const remoteVideoRef = useRef<HTMLDivElement>(null);
  const clientRef = useRef<IAgoraRTCClient | null>(null);
  const cameraTrackRef = useRef<ICameraVideoTrack | null>(null);
  const micTrackRef = useRef<IMicrophoneAudioTrack | null>(null);
  const remoteVideoTrackRef = useRef<IRemoteVideoTrack | null>(null);
  const autoStartedRef = useRef(false);

  useEffect(() => setCurrentWallet(wallet), [wallet]);

  const loadRoomsAndGifts = useCallback(async () => {
    const [{ data: roomData }, { data: giftData }] = await Promise.all([
      supabase.from('live_rooms').select('id, host_user_id, title, channel_name, viewer_count, started_at').eq('status', 'live').order('started_at', { ascending: false }),
      supabase.from('live_gifts').select('id, slug, name, price_fcfa, animation_url').eq('is_active', true).order('price_fcfa'),
    ]);
    setRooms((roomData ?? []) as LiveRoom[]);
    setGifts((giftData ?? []) as LiveGift[]);
  }, []);

  useEffect(() => {
    void loadRoomsAndGifts();
    const interval = window.setInterval(() => void loadRoomsAndGifts(), 15000);
    return () => window.clearInterval(interval);
  }, [loadRoomsAndGifts]);

  useEffect(() => {
    if (!activeRoom) return;
    const channel = supabase
      .channel(`live-gifts-${activeRoom.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_gift_transactions', filter: `room_id=eq.${activeRoom.id}` }, (payload: { new: { id: string; gift_id: string; sender_user_id: string } }) => {
        const gift = gifts.find((item) => item.id === payload.new.gift_id);
        if (!gift) return;
        setGiftBurst({ id: payload.new.id, sender: payload.new.sender_user_id === session?.user.id ? (profile?.display_name ?? 'مستخدم') : 'مستخدم', giftName: gift.name, animationUrl: gift.animation_url });
        window.setTimeout(() => setGiftBurst(null), 2800);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [activeRoom, gifts, profile?.display_name, session?.user.id]);

  const leaveAgora = useCallback(async () => {
    const client = clientRef.current;
    if (client) {
      client.removeAllListeners();
      await client.leave();
      clientRef.current = null;
    }
    cameraTrackRef.current?.close();
    micTrackRef.current?.close();
    cameraTrackRef.current = null;
    micTrackRef.current = null;
    remoteVideoTrackRef.current = null;
    if (localVideoRef.current) localVideoRef.current.replaceChildren();
    if (remoteVideoRef.current) remoteVideoRef.current.replaceChildren();
    setIsLive(false);
  }, []);

  const handleLeave = async () => {
    if (activeRoom && !isHost) {
      await supabase.rpc('decrement_viewer_count', { p_room_id: activeRoom.id });
    }
    await leaveAgora();
    setActiveRoom(null);
    onExit?.();
  };

  useEffect(() => () => { void leaveAgora(); }, [leaveAgora]);

  const getToken = async (channelName: string, role: 'host' | 'audience') => {
    const { data, error: tokenError } = await supabase.functions.invoke('agora-token', { body: { channelName, role } });
    if (tokenError || !data?.appId || data.channelName !== channelName || !data.uid) throw new Error('تعذر تجهيز البث');
    return data as { appId: string; channelName: string; uid: string; token: string | null };
  };

  const joinRoom = async (room: LiveRoom, host: boolean): Promise<boolean> => {
    if (!session) return false;
    setError(null);
    setIsJoining(true);
    try {
      await leaveAgora();
      const tokenData = await getToken(room.channel_name, host ? 'host' : 'audience');
      const client = AgoraRTC.createClient({ mode: 'live', codec: 'vp8' });
      clientRef.current = client;
      await client.setClientRole(host ? 'host' : 'audience');

      client.on('user-published', async (user: IAgoraRTCRemoteUser, mediaType) => {
        await client.subscribe(user, mediaType);
        if (mediaType === 'video' && user.videoTrack) {
          remoteVideoTrackRef.current = user.videoTrack;
          if (remoteVideoRef.current) user.videoTrack.play(remoteVideoRef.current);
        }
        if (mediaType === 'audio' && user.audioTrack) user.audioTrack.play();
      });
      client.on('user-unpublished', (_user, mediaType) => {
        if (mediaType !== 'video') return;
        remoteVideoTrackRef.current = null;
        if (remoteVideoRef.current) remoteVideoRef.current.replaceChildren();
      });

      await client.join(tokenData.appId, tokenData.channelName, tokenData.token ?? null, tokenData.uid);
      if (host) {
        const [micTrack, cameraTrack] = await AgoraRTC.createMicrophoneAndCameraTracks();
        micTrackRef.current = micTrack;
        cameraTrackRef.current = cameraTrack;
        await client.publish([micTrack, cameraTrack]);
      } else {
        await supabase.rpc('increment_viewer_count', { p_room_id: room.id });
      }
      setActiveRoom(room);
      setIsHost(host);
      setIsLive(true);
      setIsJoining(false);
      return true;
    } catch (cause) {
      console.error('live room join failed', cause);
      await leaveAgora().catch(() => {});
      setIsJoining(false);
      setError('تعذر الاتصال بالبث. حاول مرة أخرى.');
      return false;
    }
  };

  const startBroadcast = async (titleOverride?: string) => {
    if (!session) return;
    setIsStarting(true);
    setError(null);
    try {
      const { data: room, error: roomError } = await supabase.from('live_rooms').insert({ title: (titleOverride ?? title).trim() || 'بث مباشر جديد', channel_name: `noortok-${session.user.id}-${Date.now()}` }).select('id, host_user_id, title, channel_name, viewer_count, started_at').maybeSingle();
      if (roomError || !room) throw new Error('تعذر إنشاء البث');
      const joined = await joinRoom(room as LiveRoom, true);
      if (!joined) {
        await supabase.from('live_rooms').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', room.id).eq('host_user_id', session.user.id);
      }
      await loadRoomsAndGifts();
    } catch (cause) {
      console.error('broadcast start failed', cause);
      setIsStarting(false);
      setError('تعذر بدء البث. حاول مرة أخرى.');
    }
    setIsStarting(false);
  };

  const endBroadcast = async () => {
    if (!activeRoom) return;
    await leaveAgora();
    await supabase.from('live_rooms').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', activeRoom.id).eq('host_user_id', session?.user.id ?? '');
    setActiveRoom(null);
    setIsHost(false);
    if (onExit) { onExit(); return; }
    await loadRoomsAndGifts();
  };

  const sendGift = async (gift: LiveGift) => {
    if (!activeRoom || isHost) return;
    setError(null);
    const { data, error: giftError } = await supabase.rpc('send_live_gift', { p_room_id: activeRoom.id, p_gift_id: gift.id, p_quantity: 1 });
    if (giftError || !data) {
      setError(giftError?.message?.includes('Insufficient') ? 'رصيدك غير كافٍ لإرسال الهدية.' : 'تعذر إرسال الهدية.');
      return;
    }
    setCurrentWallet((previous) => previous ? { ...previous, balance: previous.balance - gift.price_fcfa } : previous);
    setShowGiftPicker(false);
    await refreshWallet();
  };

  const toggleCamera = async () => {
    const track = cameraTrackRef.current;
    if (!track) return;
    await track.setEnabled(!cameraEnabled);
    setCameraEnabled((value) => !value);
  };

  const toggleMic = async () => {
    const track = micTrackRef.current;
    if (!track) return;
    await track.setEnabled(!micEnabled);
    setMicEnabled((value) => !value);
  };

  useEffect(() => {
    if (!autoStartTitle || !session || autoStartedRef.current) return;
    autoStartedRef.current = true;
    setTitle(autoStartTitle);
    void startBroadcast(autoStartTitle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartTitle, session]);

  useEffect(() => {
    if (!isLive) return;
    if (isHost && localVideoRef.current) cameraTrackRef.current?.play(localVideoRef.current);
    if (!isHost && remoteVideoRef.current) remoteVideoTrackRef.current?.play(remoteVideoRef.current);
  }, [isLive, isHost]);

  const exitStandalone = () => { void leaveAgora().catch(() => {}); onExit?.(); };
  const busy = isStarting || isJoining;

  const liveScreen = (isLive && activeRoom) ? (
    <div className="fixed inset-0 z-[10000] bg-black animate-fade-in" dir="rtl">
      <div ref={isHost ? localVideoRef : remoteVideoRef} className="absolute inset-0 h-full w-full [&_video]:!object-cover" />
      {!isHost && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><Video className="h-12 w-12 text-white/10" /></div>}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/80 to-transparent" />

      <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 px-4 pt-[calc(12px+env(safe-area-inset-top))]">
        <div className="flex min-w-0 items-center gap-2 rounded-full bg-black/40 py-1 pl-3 pr-1 backdrop-blur">
          <span className="flex items-center gap-1 rounded-full bg-[#FE2C55] px-2 py-0.5 text-[11px] font-bold text-white"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />LIVE</span>
          <span className="truncate text-sm font-bold text-white">{activeRoom.title}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="flex items-center gap-1 rounded-full bg-black/40 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur"><Users className="h-3.5 w-3.5" />{activeRoom.viewer_count}</span>
          <button onClick={() => void (isHost ? endBroadcast() : handleLeave())} aria-label="إغلاق" className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur active:scale-90 transition-transform"><X className="h-5 w-5" /></button>
        </div>
      </div>

      {error && <div className="absolute inset-x-4 top-[calc(64px+env(safe-area-inset-top))] rounded-xl bg-red-500/90 px-3 py-2 text-center text-xs font-semibold text-white">{error}</div>}

      <div className="absolute inset-x-0 bottom-0 px-4 pb-[calc(20px+env(safe-area-inset-bottom))]">
        {!isHost && showGiftPicker && (
          <div className="mb-3 grid grid-cols-1 gap-2 rounded-2xl border border-[#FFD700]/20 bg-black/70 p-2 backdrop-blur">
            {gifts.map((gift) => <button key={gift.id} onClick={() => void sendGift(gift)} disabled={(currentWallet?.balance ?? 0) < gift.price_fcfa} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs text-white disabled:opacity-40"><span className="flex items-center gap-2"><Gift className="h-4 w-4 text-amber-400" /> {gift.name}</span><span className="text-[#FFD700]">{gift.price_fcfa} FCFA</span></button>)}
            <div className="flex items-center gap-1 text-[10px] text-white/50"><WalletCards className="h-3 w-3" /> رصيدك: {currentWallet?.balance ?? 0} FCFA</div>
          </div>
        )}
        <div className="flex items-center gap-3">
          {isHost ? (
            <>
              <button onClick={toggleMic} aria-label="الميكروفون" className={`flex h-12 w-12 items-center justify-center rounded-full backdrop-blur active:scale-90 transition ${micEnabled ? 'bg-white/15 text-white' : 'bg-[#FE2C55] text-white'}`}>{micEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}</button>
              <button onClick={toggleCamera} aria-label="الكاميرا" className={`flex h-12 w-12 items-center justify-center rounded-full backdrop-blur active:scale-90 transition ${cameraEnabled ? 'bg-white/15 text-white' : 'bg-[#FE2C55] text-white'}`}>{cameraEnabled ? <Camera className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}</button>
              <button onClick={endBroadcast} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#FE2C55] text-sm font-bold text-white shadow-lg shadow-[#FE2C55]/30 active:scale-[0.98] transition-transform"><Square className="h-4 w-4 fill-current" /> إنهاء البث</button>
            </>
          ) : (
            <>
              <button onClick={() => setShowGiftPicker((value) => !value)} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 text-sm font-bold text-black active:scale-[0.98] transition-transform"><Gift className="h-5 w-5" /> إرسال هدية</button>
              <button onClick={() => { void handleLeave(); }} className="h-12 rounded-full bg-white/15 px-5 text-sm font-bold text-white backdrop-blur">مغادرة</button>
            </>
          )}
        </div>
      </div>
      {giftBurst && <GiftOverlay burst={giftBurst} />}
    </div>
  ) : null;

  if (standalone) {
    return liveScreen ?? (
      <div className="fixed inset-0 z-[10000] flex flex-col items-center justify-center bg-black px-8 text-center animate-fade-in" dir="rtl">
        <button onClick={exitStandalone} aria-label="إغلاق" className="absolute right-4 top-[calc(12px+env(safe-area-inset-top))] flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white active:scale-90 transition-transform"><X className="h-5 w-5" /></button>
        {busy || !error ? (
          <>
            <div className="relative mb-5 flex h-20 w-20 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-[#FE2C55]/30" />
              <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[#FE2C55]"><Radio className="h-8 w-8 text-white" /></span>
            </div>
            <p className="text-base font-bold text-white">جاري بدء البث المباشر...</p>
            <p className="mt-2 text-sm text-white/50">اسمح بالوصول إلى الكاميرا والميكروفون إذا طُلب منك</p>
          </>
        ) : (
          <>
            <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white/10"><VideoOff className="h-8 w-8 text-white/60" /></span>
            <p className="text-base font-bold text-white">{error}</p>
            <p className="mt-2 text-sm text-white/50">تأكد من اتصال الإنترنت والسماح بالكاميرا ثم أعد المحاولة.</p>
            <div className="mt-6 flex w-full max-w-xs gap-3">
              <button onClick={() => void startBroadcast()} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#FE2C55] text-sm font-bold text-white active:scale-[0.98] transition-transform"><RefreshCw className="h-4 w-4" /> إعادة المحاولة</button>
              <button onClick={exitStandalone} className="h-12 rounded-full bg-white/10 px-5 text-sm font-bold text-white">رجوع</button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <section className="mt-5 rounded-2xl border border-[#FFD700]/15 bg-[#111] p-3" dir="rtl">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-[#FFD700]" />
          <h2 className="text-sm font-bold text-white">البث المباشر للمستخدمين</h2>
        </div>
        <span className="text-[10px] text-white/40">{rooms.length} بث متاح</span>
      </div>

      {error && !liveScreen && <div className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</div>}

      {session && <div className="mb-4 rounded-xl border border-[#FFD700]/15 bg-black/30 p-3"><p className="mb-2 text-xs font-bold text-white">ابدأ بثك الآن</p><div className="flex gap-2"><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white outline-none placeholder:text-white/30" placeholder="عنوان البث" /><button onClick={() => void startBroadcast()} disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-[#FFD700] px-3 py-2 text-xs font-bold text-black disabled:opacity-50">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />} ابدأ</button></div></div>}
      {rooms.length > 0 ? <div className="space-y-2">{rooms.map((room) => <button key={room.id} onClick={() => void joinRoom(room, false)} disabled={isJoining} className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3 text-right transition-colors hover:border-[#FFD700]/40 disabled:opacity-50"><span className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-red-500/15"><Radio className="h-4 w-4 text-red-400" /></span><span><span className="block text-xs font-bold text-white">{room.title}</span><span className="mt-1 block text-[10px] text-white/40">مستخدم مباشر</span></span></span><span className="flex items-center gap-1 text-[10px] text-white/40"><Users className="h-3 w-3" /> {room.viewer_count}</span></button>)}</div> : <div className="rounded-xl border border-dashed border-white/10 py-5 text-center text-xs text-white/35">لا توجد بثوث مباشرة حالياً</div>}
      {liveScreen}
    </section>
  );
}

function GiftOverlay({ burst }: { burst: GiftBurst }) {
  return <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"><div className="flex flex-col items-center rounded-2xl bg-black/60 px-5 py-3 backdrop-blur-sm"><Lottie src={burst.animationUrl} loop={false} autoplay className="h-28 w-28" /><span className="text-sm font-bold text-[#FFD700]">{burst.sender} أرسل {burst.giftName}</span></div></div>;
}

import { useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft, ChevronRight, X, User as UserIcon, Phone, Mail, KeyRound, Globe,
  Trash2, Lock, ShieldCheck, LogOut, MonitorSmartphone, Bell, Eye, EyeOff,
  Download, Wallet, Star, BarChart3, Megaphone, Users, HelpCircle, FileText,
  Smartphone, Wifi, PlayCircle, MessageCircle, Heart, UserCheck, BellRing,
  BadgeCheck, Info, Loader2, Check, Ban,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

const DELETE_ACCOUNT_FN = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-account`;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

type Settings = {
  privateAccount: boolean;
  activityStatus: boolean;
  dataSaver: boolean;
  autoplay: boolean;
  notifLikes: boolean;
  notifComments: boolean;
  notifFollows: boolean;
  notifMessages: boolean;
  language: 'ar' | 'fr';
};

const DEFAULTS: Settings = {
  privateAccount: false,
  activityStatus: true,
  dataSaver: false,
  autoplay: true,
  notifLikes: true,
  notifComments: true,
  notifFollows: true,
  notifMessages: true,
  language: 'ar',
};

const STORAGE_KEY = 'noortok_settings';

function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

export { loadSettings };

interface SettingsPageProps {
  onBack: () => void;
  onEditProfile: () => void;
  onChangePassword: () => void;
  onWallet: () => void;
  onFollowing: () => void;
  onRewards: () => void;
  onRevenue: () => void;
  onAdsAdmin: () => void;
  onTerms: () => void;
  onPrivacy: () => void;
  onSignOut: () => void;
  phone: string;
  email: string | null;
  walletBalance: number;
}

export function SettingsPage({
  onBack, onEditProfile, onChangePassword, onWallet, onFollowing, onRewards,
  onRevenue, onAdsAdmin, onTerms, onPrivacy, onSignOut, phone, email, walletBalance,
}: SettingsPageProps) {
  const { session } = useAuth();
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [showBlocked, setShowBlocked] = useState(false);
  const [showSessions, setShowSessions] = useState(false);
  const [showTwoFa, setShowTwoFa] = useState(false);
  const [showDownload, setShowDownload] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportDone, setExportDone] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleteRequested, setDeleteRequested] = useState<string | null>(null);
  const [showLanguage, setShowLanguage] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showPermissions, setShowPermissions] = useState(false);
  const [showCommentPerm, setShowCommentPerm] = useState(false);
  const [showStoryVis, setShowStoryVis] = useState(false);
  const [permissionState, setPermissionState] = useState<{ camera: string; mic: string }>({ camera: '?', mic: '?' });
  const [signOutAllBusy, setSignOutAllBusy] = useState(false);
  const [signOutAllDone, setSignOutAllDone] = useState(false);
  const [serverPrivate, setServerPrivate] = useState(false);
  const [privateBusy, setPrivateBusy] = useState(false);
  const [commentPerm, setCommentPerm] = useState<'everyone' | 'followers'>('everyone');
  const [storyVis, setStoryVis] = useState<'everyone' | 'followers'>('everyone');
  const [blocked, setBlocked] = useState<{ blocked_id: string; name: string | null; avatar: string | null }[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(false);
  const [unblocking, setUnblocking] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  const userId = session?.user.id ?? '';

  useEffect(() => {
    if (!userId) return;
    supabase
      .from('noortok_users')
      .select('is_private, comment_permission, story_visibility')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => {
        const row = data as { is_private: boolean; comment_permission: string; story_visibility: string } | null;
        setServerPrivate(row?.is_private ?? false);
        setCommentPerm(row?.comment_permission === 'followers' ? 'followers' : 'everyone');
        setStoryVis(row?.story_visibility === 'followers' ? 'followers' : 'everyone');
      });
  }, [userId]);

  const loadBlocked = useCallback(async () => {
    if (!userId) return;
    setBlockedLoading(true);
    const { data: rows } = await supabase
      .from('blocked_users')
      .select('blocked_id')
      .eq('blocker_id', userId)
      .order('created_at', { ascending: false });
    const ids = ((rows ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id);
    if (ids.length === 0) {
      setBlocked([]);
      setBlockedLoading(false);
      return;
    }
    const { data: profs } = await supabase
      .from('public_profiles')
      .select('user_id, display_name, avatar_url')
      .in('user_id', ids);
    const byId = new Map(((profs ?? []) as { user_id: string; display_name: string | null; avatar_url: string | null }[]).map((p) => [p.user_id, p]));
    setBlocked(ids.map((id) => {
      const p = byId.get(id);
      return { blocked_id: id, name: p?.display_name ?? null, avatar: p?.avatar_url ?? null };
    }));
    setBlockedLoading(false);
  }, [userId]);

  const handleUnblock = async (blockedId: string) => {
    setUnblocking(blockedId);
    await supabase.from('blocked_users').delete().eq('blocker_id', userId).eq('blocked_id', blockedId);
    setBlocked((prev) => prev.filter((b) => b.blocked_id !== blockedId));
    setUnblocking(null);
  };

  const togglePrivate = async (v: boolean) => {
    if (privateBusy) return;
    setPrivateBusy(true);
    const prev = serverPrivate;
    setServerPrivate(v);
    const { error } = await supabase.from('noortok_users').update({ is_private: v }).eq('user_id', userId);
    if (error) setServerPrivate(prev);
    setPrivateBusy(false);
  };

  const savePrivacyChoice = async (
    kind: 'comment' | 'story',
    value: 'everyone' | 'followers',
    setLocal: (v: 'everyone' | 'followers') => void,
    prev: 'everyone' | 'followers',
  ) => {
    setLocal(value);
    const col = kind === 'comment' ? 'comment_permission' : 'story_visibility';
    const { error } = await supabase.from('noortok_users').update({ [col]: value }).eq('user_id', userId);
    if (error) {
      if (kind === 'comment') setCommentPerm(prev); else setStoryVis(prev);
    }
  };

  useEffect(() => {
    if (!showPermissions) return;
    const check = async () => {
      const read = async (name: 'camera' | 'microphone') => {
        try {
          const res = await navigator.permissions.query({ name: name as PermissionName });
          return res.state;
        } catch {
          return 'n/a';
        }
      };
      const [camera, mic] = await Promise.all([read('camera'), read('microphone')]);
      setPermissionState({ camera, mic });
    };
    check();
  }, [showPermissions]);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((prev) => ({ ...prev, [key]: value }));

  const maskPhone = (p: string) => (p.length > 4 ? p.slice(0, -4).replace(/\d/g, '•') + p.slice(-4) : p);
  const maskEmail = (e: string) => e.replace(/^(.).*(@.*)$/, '$1••••$2');

  const handleSignOutAll = async () => {
    setSignOutAllBusy(true);
    await supabase.auth.signOut({ scope: 'global' });
    setSignOutAllBusy(false);
    setSignOutAllDone(true);
  };

  const callDeleteAccount = async (action: 'request' | 'confirm' | 'cancel', password?: string) => {
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    if (!token) return { error: 'auth_required' };
    const res = await fetch(DELETE_ACCOUNT_FN, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Apikey: ANON_KEY },
      body: JSON.stringify({ action, password }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      return { error: (body as { error?: string } | null)?.error ?? 'server_error' };
    }
    return { data: await res.json().catch(() => null) };
  };

  const handleDeleteRequest = async () => {
    if (deleteBusy || !deletePassword) return;
    setDeleteBusy(true);
    setDeleteError('');
    const res = await callDeleteAccount('request', deletePassword);
    if ('error' in res) {
      setDeleteError(res.error === 'wrong_password' ? 'كلمة السر غير صحيحة' : 'تعذر تنفيذ الطلب، حاول مرة أخرى');
      setDeleteBusy(false);
      return;
    }
    setDeleteRequested((res.data as { scheduled_for?: string } | null)?.scheduled_for ?? null);
    setDeleteBusy(false);
  };

  const handleDeleteConfirm = async () => {
    if (deleteBusy || !deletePassword) return;
    setDeleteBusy(true);
    setDeleteError('');
    const res = await callDeleteAccount('confirm', deletePassword);
    if ('error' in res) {
      setDeleteError(res.error === 'wrong_password' ? 'كلمة السر غير صحيحة' : 'تعذر تنفيذ الطلب، حاول مرة أخرى');
      setDeleteBusy(false);
      return;
    }
    setDeleteBusy(false);
    onSignOut();
  };

  const handleDeleteCancel = async () => {
    if (deleteBusy) return;
    setDeleteBusy(true);
    await callDeleteAccount('cancel');
    setDeleteRequested(null);
    setDeletePassword('');
    setDeleteBusy(false);
  };

  const handleExportData = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    setExportDone(false);
    setExportError(false);
    const [profileRes, videosRes, commentsRes, likesRes, followsRes, walletRes, txRes, blockedRes] = await Promise.all([
      supabase.from('noortok_users').select('display_name, phone, bio, avatar_url, cover_url, is_private, created_at').eq('user_id', userId).maybeSingle(),
      supabase.from('videos').select('id, title, category, views_count, likes_count, comments_count, status, created_at').eq('user_id', userId),
      supabase.from('comments').select('id, comment, created_at').eq('user_id', userId),
      supabase.from('likes').select('video_id, created_at').eq('user_identifier', userId),
      supabase.from('follows').select('follower_id, following_id, created_at').or(`follower_id.eq.${userId},following_id.eq.${userId}`),
      supabase.from('wallets').select('balance, created_at').eq('user_id', userId).maybeSingle(),
      supabase.from('wallet_transactions').select('id, type, amount, created_at').eq('user_id', userId),
      supabase.from('blocked_users').select('blocked_id, created_at').eq('blocker_id', userId),
    ]);
    const hasError = videosRes.error || commentsRes.error || likesRes.error || followsRes.error || txRes.error || blockedRes.error;
    if (hasError || !profileRes.data) {
      setExportBusy(false);
      setExportError(true);
      return;
    }
    const exportData = {
      exported_at: new Date().toISOString(),
      account: profileRes.data,
      videos: videosRes.data ?? [],
      comments: commentsRes.data ?? [],
      likes: likesRes.data ?? [],
      follows: followsRes.data ?? [],
      wallet: walletRes.data ?? null,
      wallet_transactions: txRes.data ?? [],
      blocked_users: blockedRes.data ?? [],
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `noortok-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportBusy(false);
    setExportDone(true);
  };

  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-40 bg-white text-black overflow-y-auto no-scrollbar" dir="rtl">
      <div className="mx-auto min-h-full w-full max-w-md pb-8">
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white/95 px-4 py-3 backdrop-blur-lg">
          <button onClick={onBack} className="active:scale-90 transition-transform">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h1 className="font-bold text-lg">الإعدادات والخصوصية</h1>
          <span className="w-6" />
        </div>

        {/* ── Account ── */}
        <Section title="الحساب">
          <Row icon={UserIcon} label="إدارة الحساب" desc="الصورة، الاسم، النبذة" onClick={onEditProfile} />
          <Row icon={Phone} label="رقم الهاتف" value={maskPhone(phone || '—')} />
          <Row icon={Mail} label="البريد الإلكتروني" value={email ? maskEmail(email) : 'غير مرتبط'} />
          <Row icon={KeyRound} label="تغيير كلمة السر" onClick={onChangePassword} />
          <Row icon={Globe} label="اللغة" value={settings.language === 'ar' ? 'العربية' : 'Français'} onClick={() => setShowLanguage(true)} />
          <Row icon={Trash2} label="حذف الحساب" danger onClick={() => setShowDelete(true)} />
        </Section>

        {/* ── Privacy (Facebook/Instagram style) ── */}
        <Section title="الخصوصية">
          <ToggleRow icon={Lock} label="حساب خاص" desc="متابعون معتمدون فقط يمكنهم مشاهدة فيديوهاتك" value={serverPrivate} onChange={togglePrivate} />
          <Row icon={EyeOff} label="الحسابات المحظورة" desc={blocked.length > 0 ? `${blocked.length} حساب` : 'لا يوجد حسابات محظورة'} onClick={() => { loadBlocked(); setShowBlocked(true); }} />
          <ToggleRow icon={Eye} label="إظهار حالة النشاط" desc="عرض آخر ظهور للمتابعين" value={settings.activityStatus} onChange={(v) => set('activityStatus', v)} />
          <Row icon={MessageCircle} label="من يمكنه التعليق" value={commentPerm === 'followers' ? 'المتابعون' : 'الجميع'} onClick={() => setShowCommentPerm(true)} />
          <Row icon={Eye} label="من يمكنه رؤية قصصي" value={storyVis === 'followers' ? 'المتابعون' : 'الجميع'} onClick={() => setShowStoryVis(true)} />
          <Row icon={Download} label="تنزيل بياناتك" desc="نسخة من بياناتك الشخصية" onClick={() => setShowDownload(true)} />
        </Section>

        {/* ── Security & login ── */}
        <Section title="الأمان والاتصال">
          <Row icon={KeyRound} label="كلمة السر" onClick={onChangePassword} />
          <Row icon={ShieldCheck} label="التحقق بخطوتين" desc="حماية إضافية لحسابك" onClick={() => setShowTwoFa(true)} />
          <Row icon={MonitorSmartphone} label="الأجهزة والاتصالات" desc="الأجهزة المتصلة بحسابك" onClick={() => { setSignOutAllDone(false); setShowSessions(true); }} />
          <Row icon={LogOut} label="تسجيل الخروج من كل الأجهزة" danger onClick={handleSignOutAll} />
        </Section>

        {/* ── Notifications ── */}
        <Section title="الإشعارات">
          <ToggleRow icon={Heart} label="الإعجابات" value={settings.notifLikes} onChange={(v) => set('notifLikes', v)} />
          <ToggleRow icon={MessageCircle} label="التعليقات" value={settings.notifComments} onChange={(v) => set('notifComments', v)} />
          <ToggleRow icon={UserCheck} label="المتابعون الجدد" value={settings.notifFollows} onChange={(v) => set('notifFollows', v)} />
          <ToggleRow icon={BellRing} label="الرسائل" value={settings.notifMessages} onChange={(v) => set('notifMessages', v)} />
        </Section>

        {/* ── Display & data ── */}
        <Section title="العرض والبيانات">
          <ToggleRow icon={Wifi} label="موفّر البيانات" desc="تقليل استهلاك الإنترنت" value={settings.dataSaver} onChange={(v) => set('dataSaver', v)} />
          <ToggleRow icon={PlayCircle} label="تشغيل الفيديوهات تلقائياً" value={settings.autoplay} onChange={(v) => set('autoplay', v)} />
          <Row icon={Smartphone} label="الأذونات" desc="الكاميرا والميكروفون" onClick={() => setShowPermissions(true)} />
        </Section>

        {/* ── Wallet & ads ── */}
        <Section title="المحفظة والإعلانات">
          <Row icon={Wallet} label="المحفظة" value={`${walletBalance.toLocaleString('fr-FR')} FCFA`} onClick={onWallet} />
          <Row icon={Star} label="مكافآتي" onClick={onRewards} />
          <Row icon={BarChart3} label="لوحة الإيرادات" onClick={onRevenue} />
          <Row icon={Megaphone} label="لوحة الإعلانات" onClick={onAdsAdmin} />
        </Section>

        {/* ── Community ── */}
        <Section title="المجتمع">
          <Row icon={Users} label="إدارة المتابعة" desc="أتابعهم / يتابعونني" onClick={onFollowing} />
        </Section>

        {/* ── Help ── */}
        <Section title="المساعدة والدعم">
          <Row icon={HelpCircle} label="الإبلاغ عن مشكلة" onClick={() => setShowHelp(true)} />
          <Row icon={FileText} label="الشروط والأحكام" onClick={onTerms} />
          <Row icon={ShieldCheck} label="سياسة الخصوصية" onClick={onPrivacy} />
        </Section>

        {/* ── Sign out + version ── */}
        <div className="px-5 pt-2">
          <button
            onClick={onSignOut}
            className="w-full flex items-center gap-3 rounded-2xl bg-red-50 border border-red-100 px-4 py-3.5 text-sm font-bold text-red-500 active:scale-[0.98] transition-transform"
          >
            <LogOut className="w-5 h-5" />
            تسجيل الخروج
          </button>
          <p className="text-center text-[11px] text-gray-400 mt-4">NoorTok v1.0 • محتوى حلال</p>
        </div>
      </div>

      {/* Blocked accounts modal */}
      <Modal open={showBlocked} title="الحسابات المحظورة" onClose={() => setShowBlocked(false)}>
        {blockedLoading ? (
          <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 text-gray-400 animate-spin" /></div>
        ) : blocked.length === 0 ? (
          <EmptyState icon={EyeOff} text="لا يوجد حسابات محظورة" hint="عند حظر شخص ما سيظهر هنا" />
        ) : (
          <div className="space-y-2">
            {blocked.map((b) => (
              <div key={b.blocked_id} className="flex items-center gap-3 rounded-xl bg-gray-50 px-4 py-3">
                {b.avatar ? (
                  <img src={b.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />
                ) : (
                  <span className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center text-sm font-bold text-gray-500">
                    {(b.name ?? '?').charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="flex-1 min-w-0 text-sm font-bold truncate">{b.name ?? 'مستخدم'}</span>
                <button
                  onClick={() => handleUnblock(b.blocked_id)}
                  disabled={unblocking === b.blocked_id}
                  className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-600 active:scale-95 transition-transform disabled:opacity-50"
                >
                  {unblocking === b.blocked_id ? '...' : 'إلغاء الحظر'}
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Sessions modal */}
      <Modal open={showSessions} title="الأجهزة والاتصالات" onClose={() => setShowSessions(false)}>
        <div className="flex items-center gap-3 rounded-xl bg-gray-50 px-4 py-3">
          <MonitorSmartphone className="w-5 h-5 text-gray-500" />
          <div className="flex-1">
            <p className="text-sm font-bold">هذا الجهاز</p>
            <p className="text-xs text-gray-400">متصل الآن</p>
          </div>
          <BadgeCheck className="w-5 h-5 text-emerald-500" />
        </div>
        {signOutAllDone && (
          <p className="mt-3 flex items-center gap-2 text-sm text-emerald-600 font-semibold">
            <Check className="w-4 h-4" /> تم تسجيل الخروج من كل الأجهزة الأخرى
          </p>
        )}
        <p className="mt-3 text-xs text-gray-400 leading-relaxed">
          لتسجيل الخروج من جميع الأجهزة، استخدم زر «تسجيل الخروج من كل الأجهزة» في صفحة الأمان.
        </p>
      </Modal>

      {/* Two-factor modal */}
      <Modal open={showTwoFa} title="التحقق بخطوتين" onClose={() => setShowTwoFa(false)}>
        <InfoBox text="التحقق بخطوتين سيُتاح قريباً. سيُطلب رمز إضافي عند الاتصال من جهاز جديد لحماية حسابك." />
      </Modal>

      {/* Download data modal */}
      <Modal open={showDownload} title="تنزيل بياناتك" onClose={() => setShowDownload(false)}>
        <p className="text-sm text-gray-500 leading-relaxed mb-4">
          سنجمع بياناتك (معلومات الحساب، الفيديوهات، التعليقات، الإعجابات، المتابعة، المحفظة) في ملف واحد يمكنك تنزيله فوراً.
        </p>
        {exportError && (
          <p className="mb-3 rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm font-semibold text-red-500">
            تعذر تجهيز الملف، حاول مرة أخرى.
          </p>
        )}
        {exportDone && (
          <p className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-600">
            <Check className="w-4 h-4" /> تم تنزيل ملف بياناتك.
          </p>
        )}
        <button
          onClick={handleExportData}
          disabled={exportBusy}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-sm font-bold text-white active:scale-[0.98] transition-transform disabled:opacity-60"
        >
          {exportBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {exportBusy ? 'جاري التجهيز...' : 'تنزيل الملف'}
        </button>
      </Modal>

      {/* Delete account modal */}
      <Modal open={showDelete} title="حذف الحساب" onClose={() => { setShowDelete(false); setDeleteError(''); setDeletePassword(''); }}>
        {deleteRequested ? (
          <>
            <div className="flex items-start gap-3 rounded-xl bg-amber-50 border border-amber-100 px-4 py-3 text-sm text-amber-700 font-semibold leading-relaxed">
              <Trash2 className="w-5 h-5 shrink-0" />
              الحذف مجدول. يمكنك التراجع خلال 7 أيام — إذا سجّلت الدخول مرة أخرى سيُلغى الطلب تلقائياً.
            </div>
            <p className="mt-3 text-sm text-gray-500 leading-relaxed">
              للحذف الفوري الآن، أكّد كلمة السر واضغط تأكيد الحذف النهائي.
            </p>
            <input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="كلمة السر"
              className="mt-3 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-black"
              dir="ltr"
            />
            {deleteError && <p className="mt-2 text-xs font-semibold text-red-500">{deleteError}</p>}
            <div className="mt-4 space-y-2">
              <button
                onClick={handleDeleteConfirm}
                disabled={deleteBusy || !deletePassword}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-red-500 px-4 py-3 text-sm font-bold text-white active:scale-[0.98] transition-transform disabled:opacity-60"
              >
                {deleteBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                تأكيد الحذف النهائي
              </button>
              <button
                onClick={handleDeleteCancel}
                disabled={deleteBusy}
                className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm font-bold text-gray-600 active:scale-[0.98] transition-transform disabled:opacity-60"
              >
                التراجع عن الحذف
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600 font-semibold leading-relaxed">
              <Trash2 className="w-5 h-5 shrink-0" />
              حذف الحساب نهائي: ستفقد فيديوهاتك ورصيد محفظتك ومتابعيك، ولا يمكن التراجع بعد انتهاء المهلة.
            </div>
            <p className="mt-3 text-sm text-gray-500 leading-relaxed">
              أكّد كلمة السر للمتابعة. سيتم جدولة الحذف بعد 7 أيام؛ تسجيل الدخول مرة أخرى يلغي الطلب.
            </p>
            <input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="كلمة السر"
              className="mt-3 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-black"
              dir="ltr"
            />
            {deleteError && <p className="mt-2 text-xs font-semibold text-red-500">{deleteError}</p>}
            <button
              onClick={handleDeleteRequest}
              disabled={deleteBusy || !deletePassword}
              className="mt-4 w-full flex items-center justify-center gap-2 rounded-xl bg-red-500 px-4 py-3 text-sm font-bold text-white active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              {deleteBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              جدولة حذف الحساب
            </button>
          </>
        )}
      </Modal>

      {/* Language modal */}
      <Modal open={showLanguage} title="اللغة" onClose={() => setShowLanguage(false)}>
        {([
          { key: 'ar' as const, label: 'العربية' },
          { key: 'fr' as const, label: 'Français' },
        ]).map((l) => (
          <button
            key={l.key}
            onClick={() => { set('language', l.key); setShowLanguage(false); }}
            className="w-full flex items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold hover:bg-gray-50 transition-colors"
          >
            {l.label}
            {settings.language === l.key && <Check className="w-4 h-4 text-[#FE2C55]" />}
          </button>
        ))}
      </Modal>

      {/* Help modal */}
      <Modal open={showHelp} title="الإبلاغ عن مشكلة" onClose={() => setShowHelp(false)}>
        <InfoBox text="استخدم زر البلاغ داخل أي فيديو أو تعليق للإبلاغ عن مشكلة. للاستفسارات الأخرى، تواصل مع الدعم من صفحة الحساب." />
      </Modal>

      {/* Comment permission modal */}
      <Modal open={showCommentPerm} title="من يمكنه التعليق" onClose={() => setShowCommentPerm(false)}>
        <PrivacyChoice
          options={[
            { key: 'everyone' as const, label: 'الجميع', desc: 'أي شخص يمكنه التعليق على فيديوهاتك' },
            { key: 'followers' as const, label: 'المتابعون', desc: 'فمن يتابعونك يمكنهم التعليق' },
          ]}
          current={commentPerm}
          onSelect={(v) => savePrivacyChoice('comment', v, setCommentPerm, commentPerm).then(() => setShowCommentPerm(false))}
        />
      </Modal>

      {/* Story visibility modal */}
      <Modal open={showStoryVis} title="من يمكنه رؤية قصصي" onClose={() => setShowStoryVis(false)}>
        <PrivacyChoice
          options={[
            { key: 'everyone' as const, label: 'الجميع', desc: 'قصصي مرئية لكل المستخدمين' },
            { key: 'followers' as const, label: 'المتابعون', desc: 'قصصي مرئية للمتابعين فقط' },
          ]}
          current={storyVis}
          onSelect={(v) => savePrivacyChoice('story', v, setStoryVis, storyVis).then(() => setShowStoryVis(false))}
        />
      </Modal>

      {/* Permissions modal */}
      <Modal open={showPermissions} title="الأذونات" onClose={() => setShowPermissions(false)}>
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3">
            <span className="text-sm font-semibold flex items-center gap-2"><Smartphone className="w-4 h-4 text-gray-500" /> الكاميرا</span>
            <PermissionBadge state={permissionState.camera} />
          </div>
          <div className="flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3">
            <span className="text-sm font-semibold flex items-center gap-2"><Bell className="w-4 h-4 text-gray-500" /> الميكروفون</span>
            <PermissionBadge state={permissionState.mic} />
          </div>
        </div>
        <p className="mt-3 text-xs text-gray-400 leading-relaxed">
          تُدار هذه الأذونات من إعدادات متصفحك أو جهازك.
        </p>
      </Modal>
    </div>
  );
}

/* ── Building blocks ── */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <p className="px-5 pb-1.5 text-[11px] font-bold text-gray-400 uppercase tracking-wide">{title}</p>
      <div className="divide-y divide-gray-50">{children}</div>
    </div>
  );
}

function Row({ icon: Icon, label, desc, value, onClick, danger }: {
  icon: typeof UserIcon; label: string; desc?: string; value?: string; onClick?: () => void; danger?: boolean;
}) {
  const content = (
    <>
      <Icon className={`w-5 h-5 shrink-0 ${danger ? 'text-red-500' : 'text-gray-600'}`} />
      <span className="flex-1 min-w-0">
        <span className={`block text-sm font-semibold truncate ${danger ? 'text-red-500' : 'text-black'}`}>{label}</span>
        {desc && <span className="block text-[11px] text-gray-400 truncate">{desc}</span>}
      </span>
      {value && <span className="text-xs text-gray-400 shrink-0" dir="ltr">{value}</span>}
      {onClick && <ChevronRight className="w-4 h-4 text-gray-300 shrink-0 rotate-180" />}
    </>
  );
  if (onClick) {
    return (
      <button onClick={onClick} className="w-full flex items-center gap-3 px-5 py-3.5 hover:bg-gray-50 active:scale-[0.99] transition-all text-right">
        {content}
      </button>
    );
  }
  return <div className="w-full flex items-center gap-3 px-5 py-3.5">{content}</div>;
}

function ToggleRow({ icon: Icon, label, desc, value, onChange }: {
  icon: typeof UserIcon; label: string; desc?: string; value: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <button onClick={() => onChange(!value)} className="w-full flex items-center gap-3 px-5 py-3.5 hover:bg-gray-50 transition-colors text-right">
      <Icon className="w-5 h-5 shrink-0 text-gray-600" />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold truncate">{label}</span>
        {desc && <span className="block text-[11px] text-gray-400">{desc}</span>}
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${value ? 'bg-[#FE2C55]' : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${value ? 'right-0.5' : 'right-[22px]'}`} />
      </span>
    </button>
  );
}

function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[11000] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-6 max-h-[80vh] overflow-y-auto no-scrollbar"
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">{title}</h3>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center active:scale-90 transition-transform">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function EmptyState({ icon: Icon, text, hint }: { icon: typeof EyeOff; text: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center py-10 text-center text-gray-400">
      <Icon className="w-10 h-10 mb-3 opacity-50" />
      <p className="text-sm font-medium">{text}</p>
      {hint && <p className="text-xs mt-1">{hint}</p>}
    </div>
  );
}

function InfoBox({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl bg-gray-50 border border-gray-100 px-4 py-3 text-sm text-gray-600 leading-relaxed">
      <Info className="w-4 h-4 shrink-0 mt-0.5 text-gray-400" />
      {text}
    </div>
  );
}

function PermissionBadge({ state }: { state: string }) {
  if (state === 'granted') {
    return <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">مسموح</span>;
  }
  if (state === 'denied') {
    return <span className="text-xs font-bold text-red-500 bg-red-50 px-2 py-1 rounded-full">ممنوع</span>;
  }
  return <span className="text-xs font-bold text-gray-400 bg-gray-100 px-2 py-1 rounded-full">—</span>;
}

function PrivacyChoice({ options, current, onSelect }: {
  options: { key: 'everyone' | 'followers'; label: string; desc: string }[];
  current: 'everyone' | 'followers';
  onSelect: (v: 'everyone' | 'followers') => void;
}) {
  return (
    <div className="space-y-2">
      {options.map((o) => (
        <button
          key={o.key}
          onClick={() => onSelect(o.key)}
          className="w-full flex items-center justify-between rounded-xl px-4 py-3 text-right hover:bg-gray-50 transition-colors"
        >
          <span>
            <span className="block text-sm font-bold">{o.label}</span>
            <span className="block text-[11px] text-gray-400 mt-0.5">{o.desc}</span>
          </span>
          {current === o.key && <Check className="w-4 h-4 text-[#FE2C55] shrink-0" />}
        </button>
      ))}
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard, Video as VideoIcon, Flag, Eye, EyeOff,
  Check, Trash2, ArrowLeft, Heart, MessageSquare, AlertTriangle,
  Wallet as WalletIcon, X, Image as ImageIcon, ArrowUpCircle, Phone,
  CreditCard, DollarSign, ShieldAlert, Ban, Loader2, Users,
  ArrowLeftRight, Sparkles,
} from 'lucide-react';
import type { Video, Report } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { adminRemoveVideo, MODERATION_NOTE_LABELS } from '@/lib/moderation';
import { ModerationCenter } from '@/components/ModerationCenter';
import { UsersManager } from '@/components/UsersManager';
import { TransfersAdmin } from '@/components/TransfersAdmin';
import { AdminCopilot } from '@/components/AdminCopilot';

interface CEOPanelProps {
  onExit: () => void;
}

type Tab = 'dashboard' | 'users' | 'videos' | 'reports' | 'topups' | 'withdrawals' | 'transfers' | 'copilot' | 'merchant';

interface TopupRequest {
  id: string;
  user_id: string;
  amount: number;
  payment_method: 'airtel' | 'moov';
  transaction_id: string | null;
  receipt_url: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
}

interface WithdrawalRequest {
  id: string;
  user_id: string;
  amount: number;
  fee_amount: number;
  net_amount: number;
  payment_method: 'airtel' | 'moov';
  phone_number: string;
  status: 'pending' | 'approved' | 'rejected';
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
}

interface CardTransaction {
  id: string;
  user_id: string;
  amount: number;
  card_last4: string;
  card_brand: 'visa' | 'mastercard';
  status: string;
  created_at: string;
}

function formatNum(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

export function CEOPanel({ onExit }: CEOPanelProps) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [videos, setVideos] = useState<Video[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [stats, setStats] = useState({
    totalVideos: 0,
    approvedVideos: 0,
    flaggedVideos: 0,
    hiddenVideos: 0,
    totalLikes: 0,
    totalComments: 0,
    totalViews: 0,
    pendingReports: 0,
  });
  const [topupRequests, setTopupRequests] = useState<TopupRequest[]>([]);
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequest[]>([]);
  const [cardTransactions, setCardTransactions] = useState<CardTransaction[]>([]);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [topupProcessing, setTopupProcessing] = useState(false);
  const [withdrawalProcessing, setWithdrawalProcessing] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [{ data: videoData }, { data: reportData }, { data: topupData }, { data: withdrawalData }, { data: cardData }] = await Promise.all([
      supabase.from('videos').select('*').order('created_at', { ascending: false }),
      supabase.from('reports').select('*, video:videos(*)').order('created_at', { ascending: false }),
      supabase.from('topup_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('withdrawal_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('card_transactions').select('*').order('created_at', { ascending: false }),
    ]);

    const vids = (videoData || []) as Video[];
    const reps = (reportData || []) as Report[];
    setVideos(vids);
    setReports(reps);
    setTopupRequests((topupData || []) as TopupRequest[]);
    setWithdrawalRequests((withdrawalData || []) as WithdrawalRequest[]);
    setCardTransactions((cardData || []) as CardTransaction[]);

    setStats({
      totalVideos: vids.length,
      approvedVideos: vids.filter((v) => v.status === 'approved').length,
      flaggedVideos: vids.filter((v) => v.status === 'hidden' && !!v.moderation_note).length,
      hiddenVideos: vids.filter((v) => v.status === 'hidden').length,
      totalLikes: vids.reduce((sum, v) => sum + v.likes_count, 0),
      totalComments: vids.reduce((sum, v) => sum + v.comments_count, 0),
      totalViews: vids.reduce((sum, v) => sum + v.views_count, 0),
      pendingReports: reps.filter((r) => r.status === 'pending').length,
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateVideoStatus = async (id: string, status: Video['status']) => {
    await supabase.from('videos').update({ status }).eq('id', id);
    setVideos((prev) => prev.map((v) => (v.id === id ? { ...v, status } : v)));
  };

  const [videoActionError, setVideoActionError] = useState('');
  const [receiptLoadingId, setReceiptLoadingId] = useState<string | null>(null);
  const [receiptErrorId, setReceiptErrorId] = useState<string | null>(null);

  const openReceipt = async (requestId: string, path: string) => {
    setReceiptErrorId(null);
    setReceiptLoadingId(requestId);
    const legacyPrefix = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/videos/receipts/`;
    if (path.startsWith(legacyPrefix)) {
      setReceiptLoadingId(null);
      window.open(path, '_blank', 'noopener,noreferrer');
      return;
    }
    const tab = window.open('', '_blank');
    const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 120);
    setReceiptLoadingId(null);
    if (error || !data?.signedUrl) {
      console.error('receipt signed url failed', error);
      tab?.close();
      setReceiptErrorId(requestId);
      return;
    }
    if (tab) {
      tab.opener = null;
      tab.location.href = data.signedUrl;
    } else {
      window.location.assign(data.signedUrl);
    }
  };

  const removeVideo = async (video: Video, banOwner: boolean) => {
    if (banOwner && !window.confirm(`حذف هذا الفيديو وحظر "${video.creator}" من النشر؟`)) return;
    setVideoActionError('');
    const res = await adminRemoveVideo(video.id, banOwner);
    if (!res.success) {
      setVideoActionError('تعذر تنفيذ الإجراء. حاول مرة أخرى.');
      return;
    }
    if (banOwner) {
      setVideos((prev) => prev
        .filter((v) => v.id !== video.id)
        .map((v) => (v.user_id && v.user_id === video.user_id ? { ...v, status: 'hidden', moderation_note: 'owner_banned' } : v)));
    } else {
      setVideos((prev) => prev.filter((v) => v.id !== video.id));
    }
  };

  const handlePendingReportsChange = useCallback((count: number) => {
    setStats((s) => (s.pendingReports === count ? s : { ...s, pendingReports: count }));
  }, []);

  const pendingTopups = topupRequests.filter(r => r.status === 'pending').length;
  const pendingWithdrawals = withdrawalRequests.filter(r => r.status === 'pending').length;
  const merchantBalance = cardTransactions.reduce((s, t) => s + t.amount, 0);
  const merchantWithdrawnFees = withdrawalRequests
    .filter(r => r.status === 'approved')
    .reduce((s, r) => s + (r.fee_amount || 0), 0);

  const approveTopup = async (id: string) => {
    setTopupProcessing(true);
    const { error } = await supabase.rpc('approve_topup_request', { p_request_id: id });
    if (!error) {
      setTopupRequests(prev => prev.map(r => r.id === id ? { ...r, status: 'approved' as const, reviewed_at: new Date().toISOString() } : r));
    }
    setTopupProcessing(false);
  };

  const rejectTopup = async (id: string, reason: string) => {
    setTopupProcessing(true);
    const { error } = await supabase.rpc('reject_topup_request', { p_request_id: id, p_reason: reason });
    if (!error) {
      setTopupRequests(prev => prev.map(r => r.id === id ? { ...r, status: 'rejected' as const, reject_reason: reason, reviewed_at: new Date().toISOString() } : r));
      setRejectingId(null);
      setRejectReason('');
    }
    setTopupProcessing(false);
  };

  const approveWithdrawal = async (id: string) => {
    setWithdrawalProcessing(true);
    const { error } = await supabase.rpc('approve_withdrawal', { p_request_id: id });
    if (!error) {
      setWithdrawalRequests(prev => prev.map(r => r.id === id ? { ...r, status: 'approved' as const, reviewed_at: new Date().toISOString() } : r));
    }
    setWithdrawalProcessing(false);
  };

  const rejectWithdrawal = async (id: string, reason: string) => {
    setWithdrawalProcessing(true);
    const { error } = await supabase.rpc('reject_withdrawal', { p_request_id: id, p_reason: reason });
    if (!error) {
      setWithdrawalRequests(prev => prev.map(r => r.id === id ? { ...r, status: 'rejected' as const, reject_reason: reason, reviewed_at: new Date().toISOString() } : r));
      setRejectingId(null);
      setRejectReason('');
    }
    setWithdrawalProcessing(false);
  };

  const navItems: { key: Tab; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    { key: 'dashboard', label: 'لوحة المعلومات', icon: LayoutDashboard },
    { key: 'users', label: 'المستخدمون', icon: Users },
    { key: 'videos', label: 'الفيديوهات', icon: VideoIcon },
    { key: 'reports', label: 'الإشراف', icon: ShieldAlert, badge: stats.pendingReports + stats.flaggedVideos },
    { key: 'topups', label: 'طلبات الشحن', icon: WalletIcon, badge: pendingTopups },
    { key: 'withdrawals', label: 'طلبات السحب', icon: ArrowUpCircle, badge: pendingWithdrawals },
    { key: 'transfers', label: 'التحويلات والصرف', icon: ArrowLeftRight },
    { key: 'copilot', label: 'مساعد ذكي', icon: Sparkles },
    { key: 'merchant', label: 'حساب التاجر', icon: CreditCard },
  ];

  return (
    <div className="min-h-screen bg-neutral-950 text-white" dir="rtl">
      {/* Top bar */}
      <div className="sticky top-0 z-30 bg-neutral-900/95 backdrop-blur-lg border-b border-neutral-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onExit}
            className="w-10 h-10 rounded-full bg-neutral-800 flex items-center justify-center hover:bg-neutral-700 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-bold text-lg flex items-center gap-2">
              <span className="text-emerald-400">CEO</span>
              لوحة التحكم
            </h1>
            <p className="text-white/40 text-xs">NoorTok Management</p>
          </div>
        </div>
      </div>

      <div className="flex">
        {/* Sidebar */}
        <nav className="hidden sm:flex flex-col gap-1 p-4 w-56 border-l border-neutral-800 min-h-[calc(100vh-64px)] sticky top-16">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition-all ${
                tab === item.key
                  ? 'bg-emerald-500 text-white'
                  : 'text-white/60 hover:bg-neutral-800 hover:text-white'
              }`}
            >
              <item.icon className="w-5 h-5" />
              <span className="flex-1 text-right">{item.label}</span>
              {item.badge ? (
                <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                  tab === item.key ? 'bg-white/20' : 'bg-red-500 text-white'
                }`}>
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        {/* Mobile tabs */}
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-neutral-900 border-t border-neutral-800 flex justify-around py-2 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`flex flex-col items-center gap-1 px-4 py-2 rounded-xl transition-colors relative ${
                tab === item.key ? 'text-emerald-400' : 'text-white/50'
              }`}
            >
              <item.icon className="w-5 h-5" />
              <span className="text-xs">{item.label}</span>
              {item.badge ? (
                <span className="absolute top-0 right-2 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 p-4 sm:p-6 pb-20 sm:pb-6 max-w-5xl">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-10 h-10 border-2 border-white/20 border-t-emerald-500 rounded-full animate-spin" />
            </div>
          ) : (
            <>
              {tab === 'dashboard' && (
                <div className="space-y-6">
                  <h2 className="text-2xl font-bold mb-4">نظرة عامة</h2>
                  {/* Stat cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <StatCard icon={VideoIcon} label="إجمالي الفيديوهات" value={formatNum(stats.totalVideos)} color="emerald" />
                    <StatCard icon={Heart} label="إجمالي الإعجابات" value={formatNum(stats.totalLikes)} color="red" />
                    <StatCard icon={MessageSquare} label="إجمالي التعليقات" value={formatNum(stats.totalComments)} color="blue" />
                    <StatCard icon={Eye} label="إجمالي المشاهدات" value={formatNum(stats.totalViews)} color="amber" />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <StatCard icon={Check} label="فيديوهات منشورة" value={formatNum(stats.approvedVideos)} color="emerald" />
                    <StatCard icon={ShieldAlert} label="محجوبة تلقائياً" value={formatNum(stats.flaggedVideos)} color="amber" />
                    <StatCard icon={EyeOff} label="فيديوهات مخفية" value={formatNum(stats.hiddenVideos)} color="neutral" />
                  </div>

                  {/* Pending videos quick view */}
                  {stats.flaggedVideos > 0 && (
                    <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-5">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-bold flex items-center gap-2">
                          <AlertTriangle className="w-5 h-5 text-amber-400" />
                          محتوى حجبه النظام تلقائياً
                        </h3>
                        <button
                          onClick={() => setTab('reports')}
                          className="text-emerald-400 text-sm font-semibold hover:text-emerald-300"
                        >
                          عرض الكل
                        </button>
                      </div>
                      <div className="space-y-2">
                        {videos.filter((v) => v.status === 'hidden' && v.moderation_note).slice(0, 3).map((v) => (
                          <div key={v.id} className="flex items-center gap-3 bg-neutral-800/50 rounded-xl p-3">
                            <img src={v.image_url} alt={v.title} className="w-12 h-16 rounded-lg object-cover blur-sm" />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold truncate">{v.title}</p>
                              <p className="text-white/40 text-xs">{v.creator}</p>
                            </div>
                            <span className="text-amber-300 text-xs font-semibold">
                              {MODERATION_NOTE_LABELS[v.moderation_note ?? ''] ?? v.moderation_note}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recent reports */}
                  {stats.pendingReports > 0 && (
                    <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-5">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-bold flex items-center gap-2">
                          <Flag className="w-5 h-5 text-red-400" />
                          بلاغات بانتظار المراجعة
                        </h3>
                        <button
                          onClick={() => setTab('reports')}
                          className="text-emerald-400 text-sm font-semibold hover:text-emerald-300"
                        >
                          عرض الكل
                        </button>
                      </div>
                      <div className="space-y-2">
                        {reports.filter((r) => r.status === 'pending').slice(0, 3).map((r) => (
                          <div key={r.id} className="flex items-center gap-3 bg-neutral-800/50 rounded-xl p-3">
                            <div className="w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center shrink-0">
                              <Flag className="w-5 h-5 text-red-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold truncate">{r.reason}</p>
                              <p className="text-white/40 text-xs">بواسطة {r.reporter}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'videos' && (
                <div className="space-y-4">
                  <h2 className="text-2xl font-bold">إدارة الفيديوهات</h2>
                  {videoActionError && <p className="text-red-400 text-sm">{videoActionError}</p>}
                  {videos.length === 0 ? (
                    <p className="text-white/40 text-center py-12">لا توجد فيديوهات</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {videos.map((v) => (
                        <div key={v.id} className="bg-neutral-900 rounded-2xl border border-neutral-800 overflow-hidden flex">
                          <img src={v.image_url} alt={v.title} className="w-24 h-32 object-cover shrink-0" />
                          <div className="flex-1 p-3 flex flex-col">
                            <div className="flex items-start justify-between gap-2 mb-1">
                              <div className="min-w-0">
                                <p className="font-semibold text-sm truncate">{v.title}</p>
                                <p className="text-white/40 text-xs">{v.creator}</p>
                              </div>
                              <StatusBadge status={v.status} />
                            </div>
                            {v.moderation_note && (
                              <p className="text-amber-300 text-[11px] font-semibold mb-1">
                                {MODERATION_NOTE_LABELS[v.moderation_note] ?? v.moderation_note}
                              </p>
                            )}
                            <div className="flex items-center gap-3 text-white/40 text-xs mb-2">
                              <span className="flex items-center gap-1"><Heart className="w-3 h-3" />{formatNum(v.likes_count)}</span>
                              <span className="flex items-center gap-1"><MessageSquare className="w-3 h-3" />{formatNum(v.comments_count)}</span>
                              <span className="flex items-center gap-1"><Eye className="w-3 h-3" />{formatNum(v.views_count)}</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5 mt-auto">
                              {v.status !== 'approved' && (
                                <button
                                  onClick={() => updateVideoStatus(v.id, 'approved')}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors flex items-center gap-1"
                                >
                                  <Check className="w-3 h-3" /> اعتماد
                                </button>
                              )}
                              {v.status !== 'hidden' && (
                                <button
                                  onClick={() => updateVideoStatus(v.id, 'hidden')}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 transition-colors flex items-center gap-1"
                                >
                                  <EyeOff className="w-3 h-3" /> إخفاء
                                </button>
                              )}
                              <button
                                onClick={() => removeVideo(v, false)}
                                className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-400 text-xs font-semibold hover:bg-red-500 hover:text-white transition-colors flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" /> حذف
                              </button>
                              {v.user_id && (
                                <button
                                  onClick={() => removeVideo(v, true)}
                                  className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors flex items-center gap-1"
                                >
                                  <Ban className="w-3 h-3" /> حذف وحظر
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'users' && <UsersManager />}

              {tab === 'reports' && (
                <ModerationCenter onPendingReportsChange={handlePendingReportsChange} />
              )}
              {tab === 'topups' && (
                <div className="space-y-4">
                  <h2 className="text-2xl font-bold">طلبات الشحن</h2>
                  {topupRequests.length === 0 ? (
                    <p className="text-white/40 text-center py-12">لا توجد طلبات شحن</p>
                  ) : (
                    <div className="space-y-3">
                      {topupRequests.map((req) => (
                        <div key={req.id} className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4">
                          <div className="flex items-start justify-between gap-3 mb-3">
                            <div className="flex items-center gap-3">
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                req.payment_method === 'airtel' ? 'bg-red-500/15' : 'bg-blue-500/15'
                              }`}>
                                <WalletIcon className={`w-5 h-5 ${req.payment_method === 'airtel' ? 'text-red-400' : 'text-blue-400'}`} />
                              </div>
                              <div>
                                <p className="font-bold text-sm">
                                  {req.payment_method === 'airtel' ? 'Airtel Money' : 'Moov Money'}
                                </p>
                                <p className="text-white/40 text-xs">
                                  {new Date(req.created_at).toLocaleString('ar')}
                                </p>
                              </div>
                            </div>
                            <div className="text-left shrink-0">
                              <p className="text-lg font-bold text-emerald-400">+{req.amount.toLocaleString('fr-FR')}</p>
                              <p className="text-white/30 text-[10px]">FCFA</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2 text-xs mb-3 bg-neutral-800/50 rounded-xl px-3 py-2">
                            <span className="text-white/50">المستخدم:</span>
                            <span className="text-white/70 font-mono" dir="ltr">{req.user_id.slice(0, 8)}...</span>
                            {req.transaction_id && (
                              <>
                                <span className="text-white/30">|</span>
                                <span className="text-white/50">معرف المعاملة:</span>
                                <span className="text-white/70 font-mono" dir="ltr">{req.transaction_id}</span>
                              </>
                            )}
                          </div>

                          {req.receipt_url && (
                            <div className="mb-3">
                              <button
                                onClick={() => openReceipt(req.id, req.receipt_url!)}
                                disabled={receiptLoadingId === req.id}
                                className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-semibold hover:text-emerald-300 disabled:opacity-50"
                              >
                                {receiptLoadingId === req.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                                عرض الإيصال
                              </button>
                              {receiptErrorId === req.id && <p className="text-red-400 text-xs mt-1">تعذر فتح الإيصال. حاول مرة أخرى.</p>}
                            </div>
                          )}

                          <TopupStatusBadge status={req.status} />

                          {req.status === 'pending' && (
                            <div className="flex gap-2 mt-3">
                              <button
                                onClick={() => approveTopup(req.id)}
                                disabled={topupProcessing}
                                className="px-3 py-2 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors flex items-center gap-1 disabled:opacity-50"
                              >
                                <Check className="w-4 h-4" /> تأكيد وإضافة الرصيد
                              </button>
                              <button
                                onClick={() => { setRejectingId(req.id); setRejectReason(''); }}
                                disabled={topupProcessing}
                                className="px-3 py-2 rounded-lg bg-red-500/20 text-red-400 text-xs font-semibold hover:bg-red-500 hover:text-white transition-colors flex items-center gap-1 disabled:opacity-50"
                              >
                                <X className="w-4 h-4" /> رفض
                              </button>
                            </div>
                          )}

                          {rejectingId === req.id && (
                            <div className="mt-3 bg-neutral-800 rounded-xl p-3 space-y-2">
                              <label className="block text-xs font-semibold text-white/50">سبب الرفض</label>
                              <textarea
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="مثال: التحويل لم يصل للرقم الصحيح"
                                rows={2}
                                className="w-full bg-neutral-900 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-red-500 placeholder:text-white/30"
                              />
                              <div className="flex gap-2">
                                <button
                                  onClick={() => rejectTopup(req.id, rejectReason || 'تم رفض الطلب')}
                                  disabled={topupProcessing}
                                  className="flex-1 px-3 py-2 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600 transition-colors disabled:opacity-50"
                                >
                                  تأكيد الرفض
                                </button>
                                <button
                                  onClick={() => { setRejectingId(null); setRejectReason(''); }}
                                  className="px-3 py-2 rounded-lg bg-neutral-700 text-white text-xs font-semibold hover:bg-neutral-600 transition-colors"
                                >
                                  إلغاء
                                </button>
                              </div>
                            </div>
                          )}

                          {req.status === 'rejected' && req.reject_reason && (
                            <div className="mt-2 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                              <p className="text-red-400/80 text-xs">سبب الرفض: {req.reject_reason}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'withdrawals' && (
                <div className="space-y-4">
                  <h2 className="text-2xl font-bold">طلبات السحب</h2>
                  {withdrawalRequests.length === 0 ? (
                    <p className="text-white/40 text-center py-12">لا توجد طلبات سحب</p>
                  ) : (
                    <div className="space-y-3">
                      {withdrawalRequests.map((req) => (
                        <div key={req.id} className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4">
                          <div className="flex items-start justify-between gap-3 mb-3">
                            <div className="flex items-center gap-3">
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                req.payment_method === 'airtel' ? 'bg-red-500/15' : 'bg-blue-500/15'
                              }`}>
                                <ArrowUpCircle className={`w-5 h-5 ${req.payment_method === 'airtel' ? 'text-red-400' : 'text-blue-400'}`} />
                              </div>
                              <div>
                                <p className="font-bold text-sm">
                                  {req.payment_method === 'airtel' ? 'Airtel Money' : 'Moov Money'}
                                </p>
                                <p className="text-white/40 text-xs">
                                  {new Date(req.created_at).toLocaleString('ar')}
                                </p>
                              </div>
                            </div>
                            <div className="text-left shrink-0">
                              <p className="text-lg font-bold text-orange-400">-{req.amount.toLocaleString('fr-FR')}</p>
                              <p className="text-white/30 text-[10px]">FCFA</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2 text-xs mb-3 bg-neutral-800/50 rounded-xl px-3 py-2">
                            <span className="text-white/50">المستخدم:</span>
                            <span className="text-white/70 font-mono" dir="ltr">{req.user_id.slice(0, 8)}...</span>
                            <span className="text-white/30">|</span>
                            <Phone className="w-3.5 h-3.5 text-white/50" />
                            <span className="text-white/70 font-mono" dir="ltr">{req.phone_number}</span>
                          </div>

                          {/* Fee breakdown */}
                          <div className="bg-neutral-800/50 rounded-xl px-3 py-2.5 mb-3 space-y-1.5">
                            <div className="flex justify-between text-xs">
                              <span className="text-white/50">المبلغ الصافي للمستخدم:</span>
                              <span className="text-emerald-400 font-bold">{(req.net_amount || req.amount).toLocaleString('fr-FR')} FCFA</span>
                            </div>
                            <div className="flex justify-between text-xs">
                              <span className="text-white/50">رسوم الخدمة (10%):</span>
                              <span className="text-orange-400 font-bold">{(req.fee_amount || 0).toLocaleString('fr-FR')} FCFA</span>
                            </div>
                            <div className="flex justify-between text-xs pt-1.5 border-t border-neutral-700">
                              <span className="text-white/70 font-semibold">إجمالي الخصم:</span>
                              <span className="text-orange-400 font-bold">{req.amount.toLocaleString('fr-FR')} FCFA</span>
                            </div>
                          </div>

                          <WithdrawalStatusBadge status={req.status} />

                          {req.status === 'pending' && (
                            <div className="flex gap-2 mt-3">
                              <button
                                onClick={() => approveWithdrawal(req.id)}
                                disabled={withdrawalProcessing}
                                className="px-3 py-2 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors flex items-center gap-1 disabled:opacity-50"
                              >
                                <Check className="w-4 h-4" /> تأكيد وتحويل {(req.net_amount || req.amount).toLocaleString('fr-FR')} FCFA
                              </button>
                              <button
                                onClick={() => { setRejectingId(req.id); setRejectReason(''); }}
                                disabled={withdrawalProcessing}
                                className="px-3 py-2 rounded-lg bg-red-500/20 text-red-400 text-xs font-semibold hover:bg-red-500 hover:text-white transition-colors flex items-center gap-1 disabled:opacity-50"
                              >
                                <X className="w-4 h-4" /> رفض واسترجاع
                              </button>
                            </div>
                          )}

                          {rejectingId === req.id && (
                            <div className="mt-3 bg-neutral-800 rounded-xl p-3 space-y-2">
                              <label className="block text-xs font-semibold text-white/50">سبب الرفض</label>
                              <textarea
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="مثال: رقم الهاتف غير صحيح"
                                rows={2}
                                className="w-full bg-neutral-900 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-red-500 placeholder:text-white/30"
                              />
                              <div className="flex gap-2">
                                <button
                                  onClick={() => rejectWithdrawal(req.id, rejectReason || 'تم رفض الطلب')}
                                  disabled={withdrawalProcessing}
                                  className="flex-1 px-3 py-2 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600 transition-colors disabled:opacity-50"
                                >
                                  تأكيد الرفض
                                </button>
                                <button
                                  onClick={() => { setRejectingId(null); setRejectReason(''); }}
                                  className="px-3 py-2 rounded-lg bg-neutral-700 text-white text-xs font-semibold hover:bg-neutral-600 transition-colors"
                                >
                                  إلغاء
                                </button>
                              </div>
                            </div>
                          )}

                          {req.status === 'rejected' && req.reject_reason && (
                            <div className="mt-2 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                              <p className="text-red-400/80 text-xs">سبب الرفض: {req.reject_reason}</p>
                              <p className="text-emerald-400/60 text-[11px] mt-1">تم استرجاع المبلغ كاملاً للمستخدم (شامل الرسوم)</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'transfers' && <TransfersAdmin />}

              {tab === 'copilot' && <AdminCopilot />}

              {tab === 'merchant' && (
                <div className="space-y-6">
                  <h2 className="text-2xl font-bold">حساب التاجر</h2>

                  {/* Merchant balance card */}
                  <div className="bg-gradient-to-br from-blue-600/30 to-blue-900/10 rounded-3xl border border-blue-500/20 p-6 text-center">
                    <div className="flex items-center justify-center gap-2 mb-3">
                      <DollarSign className="w-6 h-6 text-blue-400" />
                      <p className="text-white/50 text-sm">رصيد التاجر المجمع</p>
                    </div>
                    <p className="text-4xl font-bold text-white tracking-tight">{merchantBalance.toLocaleString('fr-FR')}</p>
                    <p className="text-blue-400 text-base font-semibold mt-1">FCFA</p>
                    <p className="text-white/40 text-xs mt-3">إجمالي المبالغ المحصلة عبر البطاقة البنكية</p>
                  </div>

                  {/* Revenue breakdown */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 text-center">
                      <CreditCard className="w-6 h-6 text-blue-400 mx-auto mb-2" />
                      <p className="text-xl font-bold text-white">{merchantBalance.toLocaleString('fr-FR')}</p>
                      <p className="text-white/40 text-xs mt-0.5">شحنات البطاقة</p>
                    </div>
                    <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 text-center">
                      <ArrowUpCircle className="w-6 h-6 text-orange-400 mx-auto mb-2" />
                      <p className="text-xl font-bold text-white">{merchantWithdrawnFees.toLocaleString('fr-FR')}</p>
                      <p className="text-white/40 text-xs mt-0.5">عمولات السحب</p>
                    </div>
                    <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 text-center">
                      <DollarSign className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                      <p className="text-xl font-bold text-white">{(merchantBalance + merchantWithdrawnFees).toLocaleString('fr-FR')}</p>
                      <p className="text-white/40 text-xs mt-0.5">إجمالي الإيرادات</p>
                    </div>
                  </div>

                  {/* Info banner */}
                  <div className="bg-blue-500/10 border border-blue-500/20 rounded-2xl p-4 flex items-start gap-3">
                    <CreditCard className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-blue-400 text-sm font-semibold">المبلغ المجمع في حساب التاجر</p>
                      <p className="text-white/50 text-xs mt-1">يتم تجميع جميع المبالغ المدفوعة عبر البطاقة البنكية هنا. يمكن للمسؤول سحب هذا الرصيد إلى حسابه الخاص في أي وقت.</p>
                    </div>
                  </div>

                  {/* Card transactions list */}
                  <div className="space-y-3">
                    <h3 className="font-bold text-base">سجل عمليات البطاقة البنكية</h3>
                    {cardTransactions.length === 0 ? (
                      <div className="text-center py-12 text-white/40">
                        <CreditCard className="w-10 h-10 mx-auto mb-2 opacity-50" />
                        <p className="text-sm">لا توجد عمليات بطاقة بعد</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {cardTransactions.map((tx) => (
                          <div key={tx.id} className="flex items-center gap-3 bg-neutral-900 rounded-xl border border-neutral-800 px-4 py-3">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              tx.card_brand === 'visa' ? 'bg-blue-500/15' : 'bg-orange-500/15'
                            }`}>
                              <CreditCard className={`w-5 h-5 ${tx.card_brand === 'visa' ? 'text-blue-400' : 'text-orange-400'}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-white text-sm font-medium">
                                {tx.card_brand === 'visa' ? 'Visa' : 'Mastercard'} •••• {tx.card_last4}
                              </p>
                              <p className="text-white/40 text-[11px]">
                                {new Date(tx.created_at).toLocaleString('ar')} — {tx.user_id.slice(0, 8)}...
                              </p>
                            </div>
                            <div className="text-left shrink-0">
                              <p className="text-emerald-400 text-sm font-bold">+{tx.amount.toLocaleString('fr-FR')}</p>
                              <p className="text-emerald-400/60 text-[10px]">FCFA</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TopupStatusBadge({ status }: { status: TopupRequest['status'] }) {
  const config: Record<TopupRequest['status'], { label: string; cls: string }> = {
    pending: { label: 'قيد المراجعة', cls: 'bg-amber-500/20 text-amber-400' },
    approved: { label: 'تم التأكيد', cls: 'bg-emerald-500/20 text-emerald-400' },
    rejected: { label: 'مرفوض', cls: 'bg-red-500/20 text-red-400' },
  };
  const c = config[status];
  return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.cls}`}>{c.label}</span>;
}

function WithdrawalStatusBadge({ status }: { status: WithdrawalRequest['status'] }) {
  const config: Record<WithdrawalRequest['status'], { label: string; cls: string }> = {
    pending: { label: 'قيد المراجعة', cls: 'bg-amber-500/20 text-amber-400' },
    approved: { label: 'تم التحويل', cls: 'bg-emerald-500/20 text-emerald-400' },
    rejected: { label: 'مرفوض', cls: 'bg-red-500/20 text-red-400' },
  };
  const c = config[status];
  return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.cls}`}>{c.label}</span>;
}

function StatCard({ icon: Icon, label, value, color }: {
  icon: typeof VideoIcon;
  label: string;
  value: string;
  color: 'emerald' | 'red' | 'blue' | 'amber' | 'neutral';
}) {
  const colors = {
    emerald: 'from-emerald-500/20 to-emerald-600/5 text-emerald-400 border-emerald-500/20',
    red: 'from-red-500/20 to-red-600/5 text-red-400 border-red-500/20',
    blue: 'from-blue-500/20 to-blue-600/5 text-blue-400 border-blue-500/20',
    amber: 'from-amber-500/20 to-amber-600/5 text-amber-400 border-amber-500/20',
    neutral: 'from-neutral-500/20 to-neutral-600/5 text-white/60 border-neutral-500/20',
  };
  return (
    <div className={`bg-gradient-to-br ${colors[color]} rounded-2xl border p-4`}>
      <Icon className="w-6 h-6 mb-2" />
      <p className="text-2xl font-bold text-white">{value}</p>
      <p className="text-white/50 text-xs mt-0.5">{label}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: Video['status'] }) {
  const config = {
    approved: { label: 'معتمد', cls: 'bg-emerald-500/20 text-emerald-400' },
    pending: { label: 'بانتظار', cls: 'bg-amber-500/20 text-amber-400' },
    hidden: { label: 'مخفي', cls: 'bg-neutral-500/20 text-white/50' },
  };
  const c = config[status];
  return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.cls}`}>{c.label}</span>;
}

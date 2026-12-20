import { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, DollarSign, Eye, TrendingUp, Check, X, Pause, Play, Trash2, BarChart3, Wallet } from 'lucide-react';
import type { Ad } from '@/lib/types';
import { supabase } from '@/lib/supabase';

interface AdsAdminPanelProps {
  onBack: () => void;
}

const GOLD = '#FFD700';

function formatNum(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

export function AdsAdminPanel({ onBack }: AdsAdminPanelProps) {
  const [ads, setAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAds = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('ads').select('*').order('created_at', { ascending: false });
    setAds((data || []) as Ad[]);
    setLoading(false);
  }, []);

  useEffect(() => { loadAds(); }, [loadAds]);

  const updateAdStatus = async (id: string, status: Ad['status']) => {
    await supabase.from('ads').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    setAds(prev => prev.map(a => a.id === id ? { ...a, status } : a));
  };

  const deleteAd = async (id: string) => {
    await supabase.from('ads').delete().eq('id', id);
    setAds(prev => prev.filter(a => a.id !== id));
  };

  const totalBudget = ads.reduce((s, a) => s + a.budget_fcfa, 0);
  const totalViews = ads.reduce((s, a) => s + a.views_count, 0);
  const totalEarnings = ads.reduce((s, a) => s + a.earnings_total, 0);
  const totalRemaining = ads.reduce((s, a) => s + a.remaining_budget, 0);
  const approvedAds = ads.filter(a => a.status === 'approved').length;
  const pendingAds = ads.filter(a => a.status === 'pending').length;

  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-neutral-950 text-white overflow-y-auto no-scrollbar" dir="rtl">
      <div className="relative mx-auto min-h-full w-full max-w-md pb-8">
        {/* Header */}
        <div className="sticky top-0 z-20 bg-neutral-900/95 backdrop-blur-lg border-b border-neutral-800 px-4 py-3 flex items-center gap-3">
          <button onClick={onBack} className="w-10 h-10 rounded-full bg-neutral-800 flex items-center justify-center hover:bg-neutral-700 transition-colors">
            <ArrowLeft className="w-5 h-5 text-white" />
          </button>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5" style={{ color: GOLD }} />
            <h1 className="font-bold text-lg">لوحة الإعلانات</h1>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-10 h-10 border-2 border-white/20 border-t-[#FFD700] rounded-full animate-spin" />
          </div>
        ) : (
          <div className="p-4 space-y-5">
            {/* Stats cards */}
            <div className="grid grid-cols-2 gap-3">
              <StatCard icon={DollarSign} label="إجمالي الميزانيات" value={`${formatNum(totalBudget)} FCFA`} color="#FFD700" />
              <StatCard icon={Eye} label="إجمالي المشاهدات" value={formatNum(totalViews)} color="#3b82f6" />
              <StatCard icon={TrendingUp} label="أرباح المشاهدين" value={`${formatNum(totalEarnings)} FCFA`} color="#10b981" />
              <StatCard icon={Wallet} label="الميزانية المتبقية" value={`${formatNum(totalRemaining)} FCFA`} color="#f59e0b" />
            </div>

            {/* Status summary */}
            <div className="flex gap-2">
              <div className="flex-1 rounded-xl bg-neutral-900 border border-neutral-800 p-3 text-center">
                <p className="text-lg font-bold text-emerald-400">{approvedAds}</p>
                <p className="text-white/40 text-xs">نشطة</p>
              </div>
              <div className="flex-1 rounded-xl bg-neutral-900 border border-neutral-800 p-3 text-center">
                <p className="text-lg font-bold text-amber-400">{pendingAds}</p>
                <p className="text-white/40 text-xs">بانتظار</p>
              </div>
              <div className="flex-1 rounded-xl bg-neutral-900 border border-neutral-800 p-3 text-center">
                <p className="text-lg font-bold text-white/60">{ads.length}</p>
                <p className="text-white/40 text-xs">إجمالي</p>
              </div>
            </div>

            {/* Ads list */}
            <div className="space-y-3">
              <h2 className="font-bold text-base">جميع الإعلانات</h2>
              {ads.length === 0 ? (
                <div className="text-center py-12 text-white/40">
                  <DollarSign className="w-10 h-10 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">لا توجد إعلانات</p>
                </div>
              ) : (
                ads.map(ad => (
                  <div key={ad.id} className="rounded-2xl bg-neutral-900 border border-neutral-800 overflow-hidden">
                    <div className="flex">
                      <img src={ad.image_url} alt={ad.title} className="w-20 h-24 object-cover shrink-0" />
                      <div className="flex-1 p-3 min-w-0">
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm truncate">{ad.company_name}</p>
                            <p className="text-white/50 text-xs truncate">{ad.title}</p>
                          </div>
                          <AdStatusBadge status={ad.status} />
                        </div>

                        {/* Progress bar */}
                        <div className="mt-2">
                          <div className="flex justify-between text-[10px] text-white/40 mb-1">
                            <span>{formatNum(ad.views_count)} / {formatNum(ad.total_views_purchased)} مشاهدة</span>
                            <span>{formatNum(ad.remaining_budget)} FCFA</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${Math.min(100, (ad.views_count / Math.max(1, ad.total_views_purchased)) * 100)}%`,
                                backgroundColor: GOLD,
                              }}
                            />
                          </div>
                        </div>

                        {/* Earnings info */}
                        <div className="flex items-center gap-3 mt-2 text-[10px] text-white/50">
                          <span className="flex items-center gap-1">
                            <DollarSign className="w-3 h-3" />
                            {formatNum(ad.budget_fcfa)} FCFA
                          </span>
                          <span className="flex items-center gap-1">
                            <TrendingUp className="w-3 h-3" />
                            أرباح: {formatNum(ad.earnings_total)} FCFA
                          </span>
                        </div>

                        {/* Action buttons */}
                        <div className="flex flex-wrap gap-1.5 mt-3">
                          {ad.status === 'pending' && (
                            <button onClick={() => updateAdStatus(ad.id, 'approved')} className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors flex items-center gap-1">
                              <Check className="w-3 h-3" /> موافقة
                            </button>
                          )}
                          {ad.status === 'approved' && (
                            <button onClick={() => updateAdStatus(ad.id, 'paused')} className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-400 text-xs font-semibold hover:bg-amber-500 hover:text-white transition-colors flex items-center gap-1">
                              <Pause className="w-3 h-3" /> إيقاف
                            </button>
                          )}
                          {ad.status === 'paused' && (
                            <button onClick={() => updateAdStatus(ad.id, 'approved')} className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-semibold hover:bg-emerald-500 hover:text-white transition-colors flex items-center gap-1">
                              <Play className="w-3 h-3" /> تفعيل
                            </button>
                          )}
                          {ad.status !== 'rejected' && ad.status === 'pending' && (
                            <button onClick={() => updateAdStatus(ad.id, 'rejected')} className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-400 text-xs font-semibold hover:bg-red-500 hover:text-white transition-colors flex items-center gap-1">
                              <X className="w-3 h-3" /> رفض
                            </button>
                          )}
                          <button onClick={() => deleteAd(ad.id)} className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-400 text-xs font-semibold hover:bg-red-500 hover:text-white transition-colors flex items-center gap-1">
                            <Trash2 className="w-3 h-3" /> حذف
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color }: {
  icon: typeof DollarSign;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="rounded-2xl bg-neutral-900 border border-neutral-800 p-4">
      <Icon className="w-5 h-5 mb-2" style={{ color }} />
      <p className="text-xl font-bold text-white">{value}</p>
      <p className="text-white/40 text-xs mt-0.5">{label}</p>
    </div>
  );
}

function AdStatusBadge({ status }: { status: Ad['status'] }) {
  const config: Record<Ad['status'], { label: string; cls: string }> = {
    approved: { label: 'نشط', cls: 'bg-emerald-500/20 text-emerald-400' },
    pending: { label: 'بانتظار', cls: 'bg-amber-500/20 text-amber-400' },
    rejected: { label: 'مرفوض', cls: 'bg-red-500/20 text-red-400' },
    paused: { label: 'متوقف', cls: 'bg-neutral-500/20 text-white/50' },
    completed: { label: 'منتهي', cls: 'bg-blue-500/20 text-blue-400' },
  };
  const c = config[status];
  return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.cls}`}>{c.label}</span>;
}

import { useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft, Lock, TrendingUp, Eye, MousePointerClick, DollarSign,
  Download, BarChart3, Loader2, Star, ArrowRight,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import {
  getRevenueSummary, getTopEarningVideos, generateRevenueCSV,
  setOwner, verifyAdminPassword, isOwner,
  type AdRevenueSummary, type TopEarningVideo,
} from '@/lib/ads';

interface AdminRevenueDashboardProps {
  onBack: () => void;
}

export function AdminRevenueDashboard({ onBack }: AdminRevenueDashboardProps) {
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [ownerStatus, setOwnerStatus] = useState(false);
  const [summary, setSummary] = useState<AdRevenueSummary | null>(null);
  const [topVideos, setTopVideos] = useState<TopEarningVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [showSetup, setShowSetup] = useState(false);
  const [admobEmail, setAdmobEmail] = useState('');

  // Check if user is already the owner
  useEffect(() => {
    (async () => {
      if (!userId) { setCheckingAuth(false); return; }
      const owner = await isOwner(userId);
      setOwnerStatus(owner);
      if (owner) setAuthenticated(true);
      setCheckingAuth(false);
    })();
  }, [userId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [s, v] = await Promise.all([
      getRevenueSummary(),
      getTopEarningVideos(),
    ]);
    setSummary(s);
    setTopVideos(v);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (authenticated) loadData();
  }, [authenticated, loadData]);

  const handlePasswordSubmit = async () => {
    setPasswordError('');
    const valid = await verifyAdminPassword(password);
    if (valid) {
      setAuthenticated(true);
    } else {
      setPasswordError('كلمة المرور غير صحيحة');
    }
  };

  const handleSetupOwner = async () => {
    const success = await setOwner(userId, admobEmail.trim() || undefined);
    if (success) {
      setOwnerStatus(true);
      setAuthenticated(true);
      setShowSetup(false);
    } else {
      setPasswordError('فشل تعيين المالك');
    }
  };

  const handleExportCSV = () => {
    if (!summary) return;
    const csv = generateRevenueCSV(summary, topVideos);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `noortok-revenue-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (checkingAuth) {
    return (
      <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-neutral-950 flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-white/20 border-t-white rounded-full animate-spin" />
      </div>
    );
  }

  // Password gate
  if (!authenticated) {
    return (
      <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-neutral-950 text-white flex flex-col" dir="rtl">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-neutral-800">
          <button onClick={onBack} className="active:scale-90 transition-transform">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h1 className="font-bold text-lg">لوحة تحكم الإيرادات</h1>
        </div>
        <div className="flex-1 flex items-center justify-center px-6">
          <div className="w-full max-w-sm">
            <div className="text-center mb-8">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-white/10 flex items-center justify-center">
                <Lock className="w-8 h-8 text-white/60" />
              </div>
              <h2 className="text-xl font-bold mb-1">دخول الإدارة</h2>
              <p className="text-white/40 text-sm">أدخل كلمة مرور الإدارة للمتابعة</p>
            </div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handlePasswordSubmit()}
              placeholder="كلمة المرور"
              className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-white/20 mb-3"
              dir="rtl"
            />
            {passwordError && (
              <p className="text-red-400 text-xs mb-3">{passwordError}</p>
            )}
            <button
              onClick={handlePasswordSubmit}
              disabled={!password.trim()}
              className="w-full py-3.5 rounded-xl bg-white text-black font-bold text-sm active:scale-95 transition-transform disabled:opacity-40"
            >
              دخول
            </button>

            {/* Owner setup for first-time */}
            <div className="mt-8 pt-6 border-t border-neutral-800">
              <p className="text-white/40 text-xs text-center mb-3">المالك الأول؟</p>
              <button
                onClick={() => setShowSetup(true)}
                className="w-full py-2.5 rounded-xl bg-neutral-800 text-white/80 font-semibold text-xs active:scale-95 transition-transform"
              >
                تعيين حسابي كمالك
              </button>
            </div>
          </div>
        </div>

        {showSetup && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm" onClick={() => setShowSetup(false)}>
            <div className="w-full max-w-sm bg-neutral-900 rounded-2xl p-6 mx-6" onClick={(e) => e.stopPropagation()} dir="rtl">
              <h3 className="text-white font-bold text-lg mb-1">تعيين المالك</h3>
              <p className="text-white/40 text-xs mb-4">سيكون لحسابك صلاحية كاملة على إيرادات الإعلانات</p>
              <input
                type="email"
                value={admobEmail}
                onChange={(e) => setAdmobEmail(e.target.value)}
                placeholder="بريد AdMob (اختياري)"
                className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-white/20 mb-3"
                dir="ltr"
              />
              <button
                onClick={handleSetupOwner}
                className="w-full py-3 rounded-xl bg-emerald-500 text-white font-bold text-sm active:scale-95 transition-transform"
              >
                تأكيد
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Dashboard
  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-neutral-950 text-white overflow-y-auto no-scrollbar" dir="rtl">
      <div className="mx-auto min-h-full w-full max-w-md">
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-neutral-800 bg-neutral-950/95 px-4 py-3 backdrop-blur-lg">
          <button onClick={onBack} className="active:scale-90 transition-transform">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h1 className="font-bold text-lg flex items-center gap-2">
            <DollarSign className="h-5 w-5 text-emerald-400" />
            إيرادات الإعلانات
          </h1>
          <button onClick={handleExportCSV} className="active:scale-90 transition-transform">
            <Download className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
          </div>
        ) : summary ? (
          <div className="px-4 py-4 space-y-4">
            {/* Owner badge */}
            {ownerStatus && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-2.5">
                <Star className="h-4 w-4 text-emerald-400 fill-emerald-400" />
                <span className="text-emerald-400 text-xs font-semibold">مالك المنصة — 100% من الإيرادات</span>
              </div>
            )}

            {/* Revenue cards */}
            <div className="grid grid-cols-2 gap-3">
              <RevenueCard
                label="إيرادات اليوم"
                value={`${summary.todayRevenue.toLocaleString('fr-FR')} FCFA`}
                icon={DollarSign}
                accent="emerald"
              />
              <RevenueCard
                label="إيرادات الشهر"
                value={`${summary.monthRevenue.toLocaleString('fr-FR')} FCFA`}
                icon={TrendingUp}
                accent="emerald"
              />
              <RevenueCard
                label="إجمالي الإيرادات"
                value={`${summary.totalRevenue.toLocaleString('fr-FR')} FCFA`}
                icon={BarChart3}
                accent="white"
                large
              />
              <RevenueCard
                label="eCPM"
                value={`${summary.eCPM.toFixed(2)} FCFA`}
                icon={TrendingUp}
                accent="white"
              />
            </div>

            {/* Impressions & Clicks */}
            <div className="rounded-2xl bg-neutral-900 border border-neutral-800 p-4">
              <h3 className="text-white/80 text-sm font-bold mb-3">الأداء</h3>
              <div className="space-y-3">
                <StatRow icon={Eye} label="مشاهدات اليوم" value={summary.todayImpressions.toLocaleString()} />
                <StatRow icon={Eye} label="إجمالي المشاهدات" value={summary.totalImpressions.toLocaleString()} />
                <StatRow icon={MousePointerClick} label="نقرات اليوم" value={summary.todayClicks.toLocaleString()} />
                <StatRow icon={MousePointerClick} label="إجمالي النقرات" value={summary.totalClicks.toLocaleString()} />
              </div>
            </div>

            {/* Top earning videos */}
            <div className="rounded-2xl bg-neutral-900 border border-neutral-800 p-4">
              <h3 className="text-white/80 text-sm font-bold mb-3 flex items-center gap-2">
                <BarChart3 className="h-4 w-4" />
                الفيديوهات الأعلى إيراداً
              </h3>
              {topVideos.length > 0 ? (
                <div className="space-y-2.5">
                  {topVideos.map((v, i) => (
                    <div key={v.video_id} className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-xs font-bold shrink-0">
                        {i + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm font-semibold truncate">{v.title}</p>
                        <p className="text-white/40 text-xs">{v.creator} • {v.impressions.toLocaleString()} مشاهدة</p>
                      </div>
                      <span className="text-emerald-400 text-sm font-bold shrink-0">
                        {v.revenue.toLocaleString('fr-FR')}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-white/30 text-xs text-center py-4">لا توجد بيانات بعد</p>
              )}
            </div>

            {/* Export button */}
            <button
              onClick={handleExportCSV}
              className="w-full py-3.5 rounded-xl bg-neutral-800 text-white font-semibold text-sm active:scale-95 transition-transform flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              تصدير تقرير CSV
            </button>

            <p className="text-white/30 text-[10px] text-center pb-4">
              جميع الإيرادات تذهب لتطوير المنصة — لا يوجد تقسيم مع المنشئين
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-white/40">
            <p className="text-sm">فشل تحميل البيانات</p>
          </div>
        )}
      </div>
    </div>
  );
}

function RevenueCard({ label, value, icon: Icon, accent, large }: {
  label: string; value: string; icon: typeof DollarSign; accent: 'emerald' | 'white'; large?: boolean;
}) {
  const color = accent === 'emerald' ? 'text-emerald-400' : 'text-white';
  const bg = accent === 'emerald' ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-neutral-900 border-neutral-800';
  return (
    <div className={`rounded-2xl border p-4 ${bg}`}>
      <Icon className={`h-4 w-4 mb-2 ${color}`} />
      <p className={`${large ? 'text-xl' : 'text-base'} font-bold ${color}`}>{value}</p>
      <p className="text-white/40 text-[11px] mt-0.5">{label}</p>
    </div>
  );
}

function StatRow({ icon: Icon, label, value }: { icon: typeof Eye; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-white/40" />
        <span className="text-white/60 text-sm">{label}</span>
      </div>
      <span className="text-white font-semibold text-sm">{value}</span>
    </div>
  );
}

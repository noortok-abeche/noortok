import { useState, useEffect } from 'react';
import { Star, Sparkles, Radio, TrendingUp, Award, ChevronLeft, Info } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { getUserRewards, REWARD_LABELS_AR, type UserReward } from '@/lib/ads';

interface UserRewardsProps {
  onBack: () => void;
}

export function UserRewards({ onBack }: UserRewardsProps) {
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const [rewards, setRewards] = useState<UserReward[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    getUserRewards(userId).then((r) => {
      setRewards(r);
      setLoading(false);
    });
  }, [userId]);

  const rewardIcon = (type: string) => {
    switch (type) {
      case 'badge_star': return Star;
      case 'free_filter': return Sparkles;
      case 'live_priority': return Radio;
      case 'algorithm_boost': return TrendingUp;
      default: return Award;
    }
  };

  const rewardColor = (type: string) => {
    switch (type) {
      case 'badge_star': return 'text-yellow-500 bg-yellow-50 border-yellow-100';
      case 'free_filter': return 'text-purple-500 bg-purple-50 border-purple-100';
      case 'live_priority': return 'text-red-500 bg-red-50 border-red-100';
      case 'algorithm_boost': return 'text-emerald-500 bg-emerald-50 border-emerald-100';
      default: return 'text-gray-500 bg-gray-50 border-gray-100';
    }
  };

  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-white text-black overflow-y-auto no-scrollbar" dir="rtl">
      <div className="mx-auto min-h-full w-full max-w-md">
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white/95 px-4 py-3 backdrop-blur-lg">
          <button onClick={onBack} className="active:scale-90 transition-transform">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h1 className="font-bold text-lg">مكافآتي</h1>
          <span className="w-6" />
        </div>

        <div className="px-5 py-5">
          {/* Info banner */}
          <div className="flex items-start gap-3 rounded-xl bg-emerald-50 border border-emerald-100 p-4 mb-5">
            <Info className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-emerald-900 text-sm font-semibold">NoorTok لا يقدم مكافآت مالية</p>
              <p className="text-emerald-700 text-xs mt-1 leading-relaxed">
                جميع عائدات الإعلانات تذهب لتطوير المنصة. نكافئ المستخدمين النشطين بمزايا تشجيعية بدلاً من المال.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-8 h-8 border-2 border-gray-200 border-t-black rounded-full animate-spin" />
            </div>
          ) : rewards.length > 0 ? (
            <div className="space-y-3">
              {rewards.map((reward) => {
                const Icon = rewardIcon(reward.reward_type);
                return (
                  <div key={reward.id} className={`flex items-center gap-3 rounded-2xl border p-4 ${rewardColor(reward.reward_type)}`}>
                    <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center shrink-0">
                      <Icon className="h-6 w-6" />
                    </div>
                    <div className="flex-1">
                      <p className="font-bold text-sm">{REWARD_LABELS_AR[reward.reward_type] ?? reward.reward_type}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {new Date(reward.granted_at).toLocaleDateString('ar')}
                      </p>
                    </div>
                    <Award className="h-5 w-5 opacity-30" />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
              <Award className="mb-3 h-12 w-12 opacity-30" />
              <p className="text-sm font-medium">لا توجد مكافآت بعد</p>
              <p className="text-xs mt-1">استمر في نشر المحتوى الحلال لكسب المكافآت</p>
            </div>
          )}

          {/* Available rewards preview */}
          <div className="mt-8 pt-6 border-t border-gray-100">
            <h3 className="font-bold text-sm mb-3 text-gray-700">المكافآت المتاحة</h3>
            <div className="grid grid-cols-2 gap-3">
              {Object.entries(REWARD_LABELS_AR).map(([type, label]) => {
                const Icon = rewardIcon(type);
                return (
                  <div key={type} className={`flex flex-col items-center gap-2 rounded-xl border p-4 ${rewardColor(type)}`}>
                    <Icon className="h-6 w-6" />
                    <span className="text-xs font-semibold text-center">{label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* How to earn */}
          <div className="mt-8 pt-6 border-t border-gray-100">
            <h3 className="font-bold text-sm mb-3 text-gray-700">كيف تكسب المكافآت</h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3 rounded-xl bg-gray-50 p-3">
                <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">انشر فيديوهات حلال بانتظام</p>
                  <p className="text-xs text-gray-500 mt-0.5">كل 5 فيديوهات معتمدة = مكافأة نجمة</p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl bg-gray-50 p-3">
                <div className="w-8 h-8 rounded-full bg-yellow-100 flex items-center justify-center shrink-0">
                  <Star className="h-4 w-4 text-yellow-600" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">اجمع 1000 مشاهدة</p>
                  <p className="text-xs text-gray-500 mt-0.5">تحسين الخوارزمية لفيديوهاتك القادمة</p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl bg-gray-50 p-3">
                <div className="w-8 h-8 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                  <Radio className="h-4 w-4 text-red-600" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">ابثث مباشر 3 مرات</p>
                  <p className="text-xs text-gray-500 mt-0.5">أولوية في البث المباشر</p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl bg-gray-50 p-3">
                <div className="w-8 h-8 rounded-full bg-purple-100 flex items-center justify-center shrink-0">
                  <Sparkles className="h-4 w-4 text-purple-600" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">ادعُ أصدقاءك</p>
                  <p className="text-xs text-gray-500 mt-0.5">فلاتر حصرية مجانية عند تسجيل 3 أصدقاء</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

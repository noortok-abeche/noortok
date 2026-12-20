import { ChevronLeft, Shield, Sparkles, Star, Radio, TrendingUp, Check } from 'lucide-react';

interface TermsPageProps {
  onBack: () => void;
  onAgree?: () => void;
  showAgreeButton?: boolean;
}

export function TermsPage({ onBack, onAgree, showAgreeButton = false }: TermsPageProps) {
  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-white text-black overflow-y-auto no-scrollbar" dir="rtl">
      <div className="mx-auto min-h-full w-full max-w-md">
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white/95 px-4 py-3 backdrop-blur-lg">
          <button onClick={onBack} className="active:scale-90 transition-transform">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h1 className="font-bold text-lg">الشروط والأحكام</h1>
          <span className="w-6" />
        </div>

        <div className="px-5 py-6 space-y-6">
          {/* Intro */}
          <div className="flex flex-col items-center text-center pb-2">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 flex items-center justify-center mb-3">
              <Shield className="h-7 w-7 text-emerald-600" />
            </div>
            <h2 className="text-xl font-bold">شروط استخدام NoorTok</h2>
            <p className="text-gray-500 text-sm mt-1">آخر تحديث: أكتوبر 2026</p>
          </div>

          {/* Ad Revenue Section - most important */}
          <section className="rounded-2xl bg-emerald-50 border border-emerald-100 p-5">
            <h3 className="font-bold text-base mb-2 text-emerald-900">سياسة الإيرادات الإعلانية</h3>
            <p className="text-sm text-emerald-800 leading-relaxed mb-3">
              الأرباح الإعلانية تستخدم لتطوير التطبيق ودعم المحتوى الحلال، ولا يتم تقسيمها حالياً مع المنشئين.
            </p>
            <p className="text-sm text-emerald-700 leading-relaxed">
              NoorTok لا يقدم حالياً مكافآت مالية للمستخدمين. جميع عائدات الإعلانات تذهب لصيانة وتطوير المنصة.
            </p>
          </section>

          {/* Rewards instead of money */}
          <section>
            <h3 className="font-bold text-base mb-3">المكافآت غير المالية</h3>
            <p className="text-gray-600 text-sm leading-relaxed mb-3">
              بدلاً من المكافآت المالية، نقدم للمستخدمين النشطين مزايا تشجيعية:
            </p>
            <div className="space-y-2.5">
              <RewardRow icon={Star} title="وسام نجم نور" desc="لأصحاب الفيديوهات الأكثر مشاهدة" color="text-yellow-500" />
              <RewardRow icon={Sparkles} title="فلاتر نور مجانية" desc="فلاتر خاصة للمستخدمين المميزين" color="text-purple-500" />
              <RewardRow icon={Radio} title="أولية في البث المباشر" desc="بثوك يظهر أولاً للمتابعين" color="text-red-500" />
              <RewardRow icon={TrendingUp} title="دعم الخوارزمية" desc="فيديوهاتك تظهر لأكثر أشخاص" color="text-emerald-500" />
            </div>
          </section>

          {/* Halal ads */}
          <section>
            <h3 className="font-bold text-base mb-2">إعلانات حلال</h3>
            <p className="text-gray-600 text-sm leading-relaxed">
              جميع الإعلانات على NoorTok خاضعة لمراجعة لضمان توافقها مع الشريعة الإسلامية. لا يتم عرض إعلانات تتضمن موسيقى، أو منتجات محرمة، أو محتوى غير لائق.
            </p>
          </section>

          {/* Content rules */}
          <section>
            <h3 className="font-bold text-base mb-2">قواعد المحتوى</h3>
            <ul className="space-y-2 text-sm text-gray-600">
              <Li text="المحتوى يجب أن يكون حلال ومتوافق مع القيم الإسلامية" />
              <Li text="لا للمحتوى المخالف للآداب أو الذي يحرض على الكراهية" />
              <Li text="احترم حقوق الآخرين وملكيتهم الفكرية" />
              <Li text="لا للسبام أو المحتوى المكرر" />
            </ul>
          </section>

          {/* Privacy */}
          <section>
            <h3 className="font-bold text-base mb-2">الخصوصية</h3>
            <p className="text-gray-600 text-sm leading-relaxed">
              نحترم خصوصيتك. بياناتك الشخصية محمية ولا تتم مشاركتها مع أطراف ثالثة. لا نعرض أي معلومات عن الإيرادات للمستخدمين.
            </p>
          </section>

          {/* Agree button */}
          {showAgreeButton && (
            <button
              onClick={onAgree}
              className="w-full py-3.5 rounded-full bg-[#FE2C55] text-white font-bold text-base active:scale-95 transition-transform flex items-center justify-center gap-2"
            >
              <Check className="w-5 h-5" />
              أوافق على الشروط
            </button>
          )}

          <p className="text-gray-400 text-xs text-center pb-4">
            NoorTok v1.0 — منصة فيديو حلال من أبيشي، تشاد
          </p>
        </div>
      </div>
    </div>
  );
}

function RewardRow({ icon: Icon, title, desc, color }: { icon: typeof Star; title: string; desc: string; color: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-gray-50 p-3">
      <Icon className={`h-5 w-5 ${color} shrink-0 mt-0.5`} />
      <div>
        <p className="font-semibold text-sm text-black">{title}</p>
        <p className="text-gray-500 text-xs mt-0.5">{desc}</p>
      </div>
    </div>
  );
}

function Li({ text }: { text: string }) {
  return (
    <li className="flex items-start gap-2">
      <span className="w-1.5 h-1.5 rounded-full bg-gray-400 mt-2 shrink-0" />
      <span>{text}</span>
    </li>
  );
}

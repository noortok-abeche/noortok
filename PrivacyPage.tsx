import { ChevronLeft, ShieldCheck, Lock, Eye, Share2, Smartphone, Trash2, Cookie } from 'lucide-react';

interface PrivacyPageProps {
  onBack: () => void;
}

export function PrivacyPage({ onBack }: PrivacyPageProps) {
  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-white text-black overflow-y-auto no-scrollbar" dir="rtl">
      <div className="mx-auto min-h-full w-full max-w-md">
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white/95 px-4 py-3 backdrop-blur-lg">
          <button onClick={onBack} className="active:scale-90 transition-transform">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <h1 className="font-bold text-lg">سياسة الخصوصية</h1>
          <span className="w-6" />
        </div>

        <div className="px-5 py-6 space-y-6">
          {/* Intro */}
          <div className="flex flex-col items-center text-center pb-2">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 flex items-center justify-center mb-3">
              <ShieldCheck className="h-7 w-7 text-emerald-600" />
            </div>
            <h2 className="text-xl font-bold">خصوصيتك أولوية</h2>
            <p className="text-gray-500 text-sm mt-1">آخر تحديث: أكتوبر 2026</p>
          </div>

          {/* Data collected */}
          <section>
            <SectionTitle icon={Eye} title="البيانات التي نجمعها" />
            <ul className="space-y-2 text-sm text-gray-600">
              <Li text="بيانات الحساب: رقم الهاتف أو البريد الإلكتروني، اسم العرض، الصورة الشخصية والنبذة التعريفية" />
              <Li text="المحتوى الذي تنشره: الفيديوهات، التعليقات، القصص والرسائل" />
              <Li text="بيانات الاستخدام: المشاهدات، الإعجابات والمتابعات لتحسين التوصيات" />
              <Li text="بيانات المحفظة: المعاملات المالية داخل التطبيق فقط" />
            </ul>
          </section>

          {/* Use of data */}
          <section>
            <SectionTitle icon={Lock} title="كيف نستخدم بياناتك" />
            <p className="text-gray-600 text-sm leading-relaxed">
              نستخدم بياناتك لتشغيل الخدمة: عرض الفيديوهات المناسبة لك، إدارة حسابك ومحفظتك، ضمان سلامة المحتوى عبر المراجعة، والتواصل معك بشأن حسابك. لا نبيع بياناتك ولا نشاركها مع أطراف ثالثة لأغراض تجارية.
            </p>
          </section>

          {/* Sharing */}
          <section>
            <SectionTitle icon={Share2} title="مشاركة البيانات" />
            <p className="text-gray-600 text-sm leading-relaxed">
              لا نشارك معلوماتك الشخصية إلا عند الالتزام القانوني أو لحماية المنصة والمستخدمين. المحتوى الذي تنشره قد يظهر لغيرك من المستخدمين حسب إعدادات الخصوصية.
            </p>
          </section>

          {/* Storage & security */}
          <section>
            <SectionTitle icon={Cookie} title="التخزين والأمان" />
            <p className="text-gray-600 text-sm leading-relaxed">
              تُخزن بياناتك بشكل مؤمّن ومشفرة أثناء النقل. كلمات المرور لا تُحفظ أبداً بصورة صريحة. نحتفظ بسجل المحفظة والمعاملات لضمان الشفافية وحل أي نزاع.
            </p>
          </section>

          {/* Your rights */}
          <section>
            <SectionTitle icon={Smartphone} title="حقوقك" />
            <ul className="space-y-2 text-sm text-gray-600">
              <Li text="الوصول إلى بياناتك وتصحيحها من صفحة حسابك" />
              <Li text="حذف المحتوى الذي تنشره في أي وقت" />
              <Li text="طلب حذف حسابك عبر التواصل مع الدعم" />
            </ul>
          </section>

          {/* Retention */}
          <section>
            <SectionTitle icon={Trash2} title="الاحتفاظ بالبيانات" />
            <p className="text-gray-600 text-sm leading-relaxed">
              نحتفظ ببياناتك طوال نشاط حسابك. عند حذف الحساب، تُحذف بياناتك الشخصية خلال فترة قصيرة، ما عدا ما يتطلب القانون الاحتفاظ به.
            </p>
          </section>

          {/* Contact */}
          <section className="rounded-2xl bg-emerald-50 border border-emerald-100 p-5">
            <h3 className="font-bold text-base mb-2 text-emerald-900">التواصل معنا</h3>
            <p className="text-sm text-emerald-800 leading-relaxed">
              لأي سؤال حول الخصوصية أو لحذف بياناتك، تواصل مع فريق الدعم داخل التطبيق من صفحة الحساب.
            </p>
          </section>

          <p className="text-gray-400 text-xs text-center pb-4">
            NoorTok v1.0 — منصة فيديو حلال من أبيشي، تشاد
          </p>
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ icon: Icon, title }: { icon: typeof Eye; title: string }) {
  return (
    <h3 className="font-bold text-base mb-3 flex items-center gap-2">
      <Icon className="h-5 w-5 text-emerald-600" />
      {title}
    </h3>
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

import { useState, useMemo } from 'react';
import {
  Search, X,
  Heart, Users, ShoppingBag, DollarSign, GraduationCap,
  Send, HandHeart, Stethoscope, Briefcase, Sprout,
  Plane, Truck, Building2, HeartHandshake, BookOpen,
  Zap, Camera, Video, Tv,
} from 'lucide-react';

type Service = {
  id: string;
  label: string;
  icon: typeof Heart;
  isNew?: boolean;
};

const services: Service[] = [
  { id: 'live', label: 'التلفاز المباشر', icon: Tv },
  { id: 'needy', label: 'المحتاجين', icon: Users },
  { id: 'trade', label: 'التجارة', icon: ShoppingBag },
  { id: 'earn', label: 'الربح', icon: DollarSign },
  { id: 'univ', label: 'الجامعات', icon: GraduationCap },
  { id: 'transfer', label: 'التحويلات', icon: Send },
  { id: 'aid', label: 'المساعدات', icon: HandHeart },
  { id: 'health', label: 'الصحة', icon: Stethoscope },
  { id: 'jobs', label: 'الوظائف', icon: Briefcase },
  { id: 'agri', label: 'الزراعة', icon: Sprout },
  { id: 'hajj', label: 'الحج', icon: Plane },
  { id: 'delivery', label: 'التوصيل', icon: Truck },
  { id: 'realestate', label: 'العقار', icon: Building2 },
  { id: 'marriage', label: 'الزواج', icon: HeartHandshake },
  { id: 'quran', label: 'القرآن', icon: BookOpen },
  { id: 'energy', label: 'الطاقة', icon: Zap },
  { id: 'photo', label: 'التصوير', icon: Camera, isNew: true },
  { id: 'video', label: 'الفيديو', icon: Video, isNew: true },
];

type MenuScreenProps = {
  onBack: () => void;
  onNavigate?: (view: string) => void;
};

export function MenuScreen({ onBack, onNavigate }: MenuScreenProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    if (!query.trim()) return services;
    return services.filter((s) => s.label.includes(query.trim()));
  }, [query]);

  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-black text-white overflow-y-auto no-scrollbar" dir="rtl">
      {/* Gold particle background */}
      <div className="pointer-events-none fixed inset-0 opacity-[0.07]">
        {Array.from({ length: 30 }).map((_, i) => (
          <div
            key={i}
            className="absolute rounded-full bg-[#FFD700]"
            style={{
              width: `${1 + (i % 3)}px`,
              height: `${1 + (i % 3)}px`,
              top: `${(i * 37) % 100}%`,
              left: `${(i * 53) % 100}%`,
            }}
          />
        ))}
      </div>

      <div className="relative mx-auto min-h-full w-full max-w-md pb-4">
        {/* Header */}
        <div className="sticky top-0 z-20 bg-black/90 backdrop-blur-lg">
          <div className="flex items-center justify-between px-4 pt-5 pb-3">
            <button onClick={onBack} className="text-white/60 active:scale-90 transition-transform">
              <X className="h-5 w-5" />
            </button>
            <h1 className="text-xl font-black tracking-wide" style={{ color: '#FFD700', textShadow: '0 0 20px rgba(255,215,0,0.3)' }}>
              القائمة
            </h1>
            <div className="w-5" />
          </div>

          {/* Search bar */}
          <div className="px-4 pb-4">
            <div className="flex items-center gap-2.5 rounded-xl border border-[#FFD700]/30 bg-[#1a1a1a] px-4 py-3">
              <Search className="h-4 w-4 shrink-0" style={{ color: '#FFD700' }} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث عن خدمة..."
                className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[#FFD700]/40"
              />
            </div>
          </div>
        </div>

        {/* Services grid */}
        <div className="grid grid-cols-3 gap-2.5 px-4 pt-2">
          {filtered.map((svc) => {
            const Icon = svc.icon;
            return (
              <button
                key={svc.id}
                onClick={() => {
                  if (svc.id === 'trade' && onNavigate) {
                    onNavigate('advertiser');
                  } else if (svc.id === 'live' && onNavigate) {
                    onNavigate('livetv');
                  }
                }}
                className="group relative flex flex-col items-center justify-center gap-2.5 rounded-xl border bg-[#1a1a1a] p-4 transition-all active:scale-95"
                style={{
                  borderColor: svc.isNew ? '#ef4444' : 'rgba(255,215,0,0.2)',
                }}
              >
                {svc.isNew && (
                  <span className="absolute -top-1.5 -right-1.5 rounded-full bg-red-500 px-1.5 py-0.5 text-[8px] font-black text-white">
                    NEW
                  </span>
                )}
                <Icon
                  className="h-7 w-7 transition-transform group-active:scale-110"
                  style={{ color: svc.isNew ? '#ef4444' : '#FFD700' }}
                  strokeWidth={1.5}
                />
                <span className="text-center text-xs font-semibold text-white">{svc.label}</span>
              </button>
            );
          })}
        </div>

        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-[#FFD700]/40">
            <Search className="mb-3 h-10 w-10" />
            <p className="text-sm">لا توجد نتائج</p>
          </div>
        )}
      </div>

    </div>
  );
}

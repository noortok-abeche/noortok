import { Ban, Glasses, Cat, Crown, Heart, Smile, Star, Loader2, RotateCcw, type LucideIcon } from 'lucide-react';
import { AR_EFFECTS, NO_BEAUTY, type ArEffectId, type Beauty } from '@/lib/camera-effects';

export type TrackerStatus = 'idle' | 'loading' | 'ready' | 'error';

const EFFECT_ICONS: Record<ArEffectId, LucideIcon> = {
  none: Ban,
  glasses: Glasses,
  cat: Cat,
  crown: Crown,
  hearts: Heart,
  blush: Smile,
  stars: Star,
};

const RED = '#FE2C55';

function StatusLine({ status }: { status: TrackerStatus }) {
  if (status === 'loading') {
    return (
      <p className="flex items-center justify-center gap-2 text-white/70 text-[11px] mt-2">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> جاري تجهيز تتبّع الوجه...
      </p>
    );
  }
  if (status === 'error') {
    return <p className="text-center text-amber-300 text-[11px] mt-2">تعذر تشغيل تتبّع الوجه على هذا الجهاز. الإشراق والفلاتر ما زالت تعمل.</p>;
  }
  return null;
}

interface EffectsGridProps {
  value: ArEffectId;
  onChange: (id: ArEffectId) => void;
  status: TrackerStatus;
}

export function ArEffectsPanel({ value, onChange, status }: EffectsGridProps) {
  return (
    <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3 animate-fade-in">
      <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
        {AR_EFFECTS.map((e) => {
          const Icon = EFFECT_ICONS[e.id];
          const active = value === e.id;
          return (
            <button key={e.id} onClick={() => onChange(e.id)} className="shrink-0 flex flex-col items-center gap-1.5 active:scale-90 transition-transform">
              <span
                className={`w-14 h-14 rounded-2xl flex items-center justify-center border-2 transition-all ${active ? 'border-white bg-white/20 scale-105' : 'border-transparent bg-white/10'}`}
              >
                <Icon className="w-6 h-6" style={{ color: active ? RED : '#fff' }} strokeWidth={1.8} />
              </span>
              <span className={`text-[10px] font-semibold ${active ? 'text-white' : 'text-white/70'}`}>{e.label}</span>
            </button>
          );
        })}
      </div>
      {value !== 'none' && <StatusLine status={status} />}
    </div>
  );
}

interface BeautyPanelProps {
  value: Beauty;
  onChange: (b: Beauty) => void;
  status: TrackerStatus;
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const pct = Math.round(value * 100);
  return (
    <label className="block">
      <span className="flex items-center justify-between text-white text-xs font-semibold mb-1.5">
        <span>{label}</span>
        <span className="tabular-nums text-white/70">{pct}</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={pct}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
        style={{ background: `linear-gradient(to left, rgba(255,255,255,0.2) ${100 - pct}%, ${RED} ${100 - pct}%)`, accentColor: RED }}
      />
    </label>
  );
}

export function BeautyPanel({ value, onChange, status }: BeautyPanelProps) {
  const touched = value.smooth > 0 || value.brighten > 0;
  return (
    <div className="bg-black/60 backdrop-blur-md rounded-2xl p-4 space-y-4 animate-fade-in">
      <Slider label="تنعيم البشرة" value={value.smooth} onChange={(smooth) => onChange({ ...value, smooth })} />
      <Slider label="إشراق" value={value.brighten} onChange={(brighten) => onChange({ ...value, brighten })} />
      <div className="flex items-center justify-between">
        <button
          onClick={() => onChange({ smooth: 0.5, brighten: 0.35 })}
          className="px-3 h-8 rounded-full bg-white text-black text-xs font-bold active:scale-95 transition-transform"
        >
          تجميل تلقائي
        </button>
        <button
          onClick={() => onChange(NO_BEAUTY)}
          disabled={!touched}
          className="flex items-center gap-1 px-3 h-8 rounded-full bg-white/10 text-white text-xs font-semibold active:scale-95 transition disabled:opacity-40"
        >
          <RotateCcw className="w-3.5 h-3.5" /> إعادة ضبط
        </button>
      </div>
      {value.smooth > 0 && <StatusLine status={status} />}
    </div>
  );
}

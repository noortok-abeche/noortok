import { Home, Compass, Plus, Inbox, UserRound } from 'lucide-react';

export type TabView = 'feed' | 'explore' | 'inbox' | 'profile';

type BottomNavProps = {
  active: TabView;
  onNavigate: (view: TabView) => void;
  onUpload: () => void;
  isGuest?: boolean;
  inboxBadge?: number;
};

const GOLD = '#FFD700';
const INACTIVE = '#9ca3af';

export function BottomNav({ active, onNavigate, onUpload, isGuest = false, inboxBadge = 0 }: BottomNavProps) {
  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-[9999]"
      style={{
        height: 'calc(56px + env(safe-area-inset-bottom))',
        paddingBottom: 'env(safe-area-inset-bottom)',
        background: 'rgba(0,0,0,0.95)',
        backdropFilter: 'blur(12px)',
        borderTop: '1px solid rgba(255,215,0,0.2)',
      }}
    >
      <div className="mx-auto flex h-full max-w-md items-center justify-around px-2">
        {/* Accueil */}
        <button
          onClick={() => onNavigate('feed')}
          className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform"
        >
          <Home
            className="h-6 w-6"
            style={{ color: active === 'feed' ? GOLD : INACTIVE }}
            fill={active === 'feed' ? GOLD : 'none'}
          />
          <span className="text-[10px] font-semibold" style={{ color: active === 'feed' ? GOLD : INACTIVE }}>
            الرئيسية
          </span>
        </button>

        {/* استكشاف */}
        <button
          onClick={() => onNavigate('explore')}
          className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform"
        >
          <Compass className="h-6 w-6" style={{ color: active === 'explore' ? GOLD : INACTIVE }} />
          <span className="text-[10px] font-semibold" style={{ color: active === 'explore' ? GOLD : INACTIVE }}>
            استكشاف
          </span>
        </button>

        {/* Center + button */}
        <button
          onClick={onUpload}
          aria-label="Créer"
          className="flex items-center justify-center rounded-xl active:scale-90 transition-transform"
          style={{
            width: '56px',
            height: '36px',
            background: 'linear-gradient(90deg, #25F4EE, white, #FE2C55)',
            borderLeft: '4px solid #FFD700',
            borderRight: '4px solid #FFD700',
          }}
        >
          <Plus className="h-6 w-6 text-black" strokeWidth={3} />
        </button>

        {/* Boîte */}
        <button
          onClick={() => isGuest ? onUpload() : onNavigate('inbox')}
          className="relative flex flex-col items-center gap-0.5 active:scale-90 transition-transform"
        >
          <Inbox className="h-6 w-6" style={{ color: active === 'inbox' ? GOLD : INACTIVE }} />
          {inboxBadge > 0 && (
            <span className="absolute -top-1.5 left-1/2 ml-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FE2C55] text-white text-[10px] font-bold flex items-center justify-center animate-fade-in">
              {inboxBadge > 99 ? '99+' : inboxBadge}
            </span>
          )}
          <span className="text-[10px] font-semibold" style={{ color: active === 'inbox' ? GOLD : INACTIVE }}>
            الوارد
          </span>
        </button>

        {/* Profil */}
        <button
          onClick={() => isGuest ? onUpload() : onNavigate('profile')}
          className="flex flex-col items-center gap-0.5 active:scale-90 transition-transform"
        >
          <UserRound className="h-6 w-6" style={{ color: active === 'profile' ? GOLD : INACTIVE }} />
          <span className="text-[10px] font-semibold" style={{ color: active === 'profile' ? GOLD : INACTIVE }}>
            الملف
          </span>
        </button>
      </div>
    </div>
  );
}

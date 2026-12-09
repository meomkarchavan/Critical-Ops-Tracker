import { Coins, Flame, ShoppingBag, Trophy } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { StatusPill } from '@/src/components/ui/StatusPill';
import { useAuth } from '@/src/lib/AuthContext';
import { cn } from '@/src/lib/cn';

const ARENA_TABS = [
  { to: '/arena/predictions', label: 'Predictions & Duels', icon: Flame },
  { to: '/arena/challenges', label: 'Challenges & Marathons', icon: Trophy },
  { to: '/arena/shop', label: 'Points Shop', icon: ShoppingBag },
] as const;

export function ArenaLayout() {
  const { account, myPlayers } = useAuth();
  const primaryPlayer = myPlayers[0] ?? null;

  return (
    <div className="space-y-3">
      <PebbleCard className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-row bg-inset text-ink">
            <Coins className="size-5" strokeWidth={1.75} />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[20px] font-semibold tracking-tight text-ink">
                Arena
              </h1>
              <StatusPill variant={primaryPlayer ? 'win' : 'neutral'}>
                {primaryPlayer ? `IGN: ${primaryPlayer.username}` : 'Unverified'}
              </StatusPill>
            </div>
            <p className="text-[12px] text-ink-2 tabular-nums">
              Virtual Points Wallet:{' '}
              <strong className="font-semibold text-ink">
                {(account?.points ?? 0).toLocaleString('en-US')} pts
              </strong>
            </p>
          </div>
        </div>

        <nav
          aria-label="Arena sections"
          className="flex flex-wrap items-center gap-1.5 rounded-full bg-inset p-1"
        >
          {ARENA_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                state={{ keepScroll: true }}
                className={({ isActive }) =>
                  cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                    isActive
                      ? 'bg-surface text-ink'
                      : 'text-ink-2 hover:text-ink'
                  )
                }
              >
                <Icon className="size-3.5" strokeWidth={1.75} />
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </PebbleCard>

      <Outlet />
    </div>
  );
}

import { NavLink } from 'react-router-dom';

const COMPETE_TABS = [
  { to: '/clans', label: 'Clans' },
  { to: '/lfg', label: 'Scrims & LFG' },
  { to: '/squads', label: 'Squads' },
  { to: '/tournaments', label: 'Tournaments' },
] as const;

export function CompeteSubNav() {
  return (
    <nav
      aria-label="Compete sections"
      className="flex flex-wrap items-center gap-1.5 rounded-pill bg-surface p-1 pebble-card w-fit"
    >
      {COMPETE_TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) =>
            isActive
              ? 'rounded-pill bg-accent-btn px-3.5 py-1.5 text-xs font-semibold text-accent-btn-fg transition-opacity'
              : 'rounded-pill px-3.5 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:bg-inset hover:text-ink'
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

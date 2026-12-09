import { Award, Flame, Globe, History, Shield, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { fetchSeasonRecapsList } from '../lib/hubApi';
import { t, type UiLang } from '../lib/i18n';

interface LeaderboardsLayoutProps {
  lang: UiLang;
}

export function LeaderboardsLayout({ lang }: LeaderboardsLayoutProps) {
  const [latestSeason, setLatestSeason] = useState<number>(1);

  useEffect(() => {
    fetchSeasonRecapsList()
      .then((res) => {
        if (res.seasons.length > 0) {
          setLatestSeason(res.seasons[0].seasonNumber);
        }
      })
      .catch(() => {});
  }, []);

  const tabs = [
    { to: '/leaderboards/global', label: t(lang, 'lb_global'), icon: Globe },
    { to: '/leaderboards/community', label: t(lang, 'lb_community'), icon: Users },
    { to: '/leaderboards/hall-of-fame', label: t(lang, 'hall_of_fame'), icon: Award },
    { to: '/leaderboards/clans', label: t(lang, 'lb_clans'), icon: Shield },
  ];

  const regionalLinks = [
    { to: '/leaderboards/india', label: 'India' },
    { to: '/leaderboards/sea', label: 'SEA' },
    { to: '/leaderboards/eu', label: 'EU' },
    { to: '/leaderboards/na', label: 'NA' },
  ];

  return (
    <div className="space-y-6 pb-16">
      <header className="space-y-3 border-b border-white/[0.08] pb-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {t(lang, 'lb_title')}
            </h1>
            <p className="mt-1 text-sm text-slate-400">{t(lang, 'lb_subtitle')}</p>
          </div>

          <nav
            aria-label="Leaderboard sections"
            className="flex flex-wrap items-center gap-1.5"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  state={{ keepScroll: true }}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-amber-500 text-[#0A0D12]'
                        : 'border border-white/10 bg-[#121720] text-slate-300 hover:border-white/25 hover:text-white'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </NavLink>
              );
            })}
            <Link
              to="/meta"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#121720] px-2.5 py-1.5 text-xs font-semibold text-amber-400 hover:border-amber-500/40 whitespace-nowrap shrink-0"
            >
              <Flame className="h-3.5 w-3.5" />
              {t(lang, 'lb_meta')}
            </Link>
            <Link
              to={`/seasons/${latestSeason}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#121720] px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
            >
              <History className="h-3.5 w-3.5" />
              {t(lang, 'lb_seasons')}
            </Link>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500">Regional Standings:</span>
          {regionalLinks.map((r) => (
            <NavLink
              key={r.to}
              to={r.to}
              state={{ keepScroll: true }}
              className={({ isActive }) =>
                `rounded px-2.5 py-1 font-semibold transition-colors ${
                  isActive
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'border border-white/[0.08] bg-[#121720] text-slate-300 hover:border-amber-500/30 hover:text-amber-300'
                }`
              }
            >
              {r.label}
            </NavLink>
          ))}
        </div>
      </header>

      <Outlet />
    </div>
  );
}

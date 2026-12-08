import {
  Award,
  CheckCircle2,
  Coins,
  Film,
  ShieldCheck,
  ShoppingBag,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { t, type UiLang } from '../lib/i18n';

interface CommunityLayoutProps {
  lang: UiLang;
}

export function CommunityLayout({ lang }: CommunityLayoutProps) {
  const { firebaseUser, myPlayers, signInWithGoogle } = useAuth();
  const verifiedPlayers = myPlayers.filter((p) => p.isVerified);

  const tabs = [
    { to: '/community/squads', label: t(lang, 'community_tab_squads'), icon: Users },
    { to: '/community/lfg', label: t(lang, 'community_tab_lfg'), icon: Swords },
    { to: '/community/predictions', label: t(lang, 'community_tab_predictions'), icon: Coins },
    { to: '/community/shop', label: t(lang, 'community_tab_shop'), icon: ShoppingBag },
    { to: '/community/challenges', label: t(lang, 'community_tab_challenges'), icon: Trophy },
    { to: '/community/vault', label: t(lang, 'community_tab_vault'), icon: Film },
    { to: '/tournaments', label: t(lang, 'nav_tournaments'), icon: Award },
  ];

  return (
    <div className="space-y-6 pb-16">
      <header className="flex flex-col justify-between gap-6 border-b border-white/[0.08] pb-5 lg:flex-row lg:items-end">
        <div className="space-y-3">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {t(lang, 'community_title')}
            </h1>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-400">
              {t(lang, 'community_subtitle')}
            </p>
          </div>

          <nav aria-label="Community sections" className="flex flex-wrap items-center gap-1.5 pt-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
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
          </nav>
        </div>

        {/* Compact Verification CTA */}
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4 lg:w-[320px] shrink-0">
          {verifiedPlayers.length > 0 ? (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Verified &amp; Archiving
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white">
                  {verifiedPlayers[0].username}
                </p>
              </div>
              <Link
                to="/account"
                className="rounded-md border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-400 whitespace-nowrap shrink-0"
              >
                Account
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-white">Claim &amp; Verify Your IGN</p>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Verify your Critical Ops IGN to archive matches, unlock C-Ops Rating, and create
                Squads.
              </p>
              {firebaseUser ? (
                <Link
                  to="/account"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verify IGN in Account
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Sign In &amp; Verify IGN
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <Outlet />
    </div>
  );
}

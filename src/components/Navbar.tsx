import { Menu, UserCheck, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { t, type UiLang } from '../lib/i18n';
import type { AppView } from '../lib/types';

interface NavbarProps {
  activeView: AppView;
  lang: UiLang;
  onNavigate: (view: AppView) => void;
}

const DESKTOP_NAV_ITEMS: Array<{ view: AppView; key: string }> = [
  { view: 'overview', key: 'nav_overview' },
  { view: 'profile', key: 'nav_profile' },
  { view: 'community', key: 'nav_community' },
  { view: 'leaderboards', key: 'nav_leaderboards' },
  { view: 'live', key: 'nav_live' },
  { view: 'streamer', key: 'nav_streamer' },
];

const MOBILE_EXTRA_ITEMS: Array<{ view: AppView; key: string }> = [
  { view: 'compare', key: 'nav_compare' },
  { view: 'rooms', key: 'nav_rooms' },
];

export function Navbar({ activeView, lang, onNavigate }: NavbarProps) {
  const { firebaseUser, account, signInWithGoogle, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (view: AppView) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0A0D12]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => handleSelect('overview')}
          className="font-display text-2xl font-bold tracking-wide text-white transition-colors hover:text-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
        >
          C-Ops Tracker
        </button>

        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          {DESKTOP_NAV_ITEMS.map((item) => {
            const isActive = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => handleSelect(item.view)}
                className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t(lang, item.key)}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {firebaseUser ? (
            <button
              type="button"
              onClick={() => handleSelect('account')}
              title={account?.email ?? firebaseUser.email ?? 'Account & IGN Verification'}
              className={`hidden sm:inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'account'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-white/15 bg-white/[0.05] text-white hover:border-amber-500/40 hover:text-amber-400'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5 text-amber-400" />
              <span className="max-w-[120px] truncate">
                {account?.displayName ?? firebaseUser.displayName ?? 'Account'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="hidden sm:inline-flex items-center justify-center rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, 'sign_in')}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-white/[0.08] text-slate-300 hover:bg-white/[0.05] hover:text-white md:hidden cursor-pointer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/[0.08] bg-[#0F141C] px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {[...DESKTOP_NAV_ITEMS, ...MOBILE_EXTRA_ITEMS].map((item) => {
              const isActive = activeView === item.view;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => handleSelect(item.view)}
                  className={`flex items-center justify-between rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-white/[0.06] text-amber-400'
                      : 'text-slate-300 hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  <span>{t(lang, item.key)}</span>
                </button>
              );
            })}
            <div className="mt-2 border-t border-white/[0.08] pt-2 space-y-1.5">
              {firebaseUser ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleSelect('account')}
                    className={`w-full rounded-md px-3 py-2 text-left text-xs font-semibold cursor-pointer ${
                      activeView === 'account'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'text-slate-200 hover:bg-white/[0.04]'
                    }`}
                  >
                    {t(lang, 'nav_account')} ({account?.displayName ?? firebaseUser.displayName ?? 'User'})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      signOut();
                      setMobileOpen(false);
                    }}
                    className="w-full rounded-md border border-white/15 px-3 py-2 text-left text-xs font-semibold text-slate-300 cursor-pointer"
                  >
                    {t(lang, 'sign_out')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    signInWithGoogle();
                    setMobileOpen(false);
                  }}
                  className="w-full rounded-md bg-amber-500 px-3 py-2 text-center text-xs font-semibold text-[#0A0D12] cursor-pointer"
                >
                  {t(lang, 'sign_in')}
                </button>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}

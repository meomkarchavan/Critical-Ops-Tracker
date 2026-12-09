import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { LeftRail } from '@/src/components/LeftRail';
import { MobileBottomNav } from '@/src/components/MobileBottomNav';
import { TopHeader } from '@/src/components/TopHeader';
import { useAuth } from '@/src/lib/AuthContext';
import type { LiveStreamerItem } from '@/src/lib/hubApi';
import { SUPPORTED_LOCALES, type UiLang } from '@/src/lib/i18n';
import type { RecentPlayer, ServerStatusMap } from '@/src/lib/types';

export interface AppShellProps {
  lang: UiLang;
  onChangeLang: (lang: UiLang) => void;
  liveStreamers: LiveStreamerItem[];
  recentPlayers: RecentPlayer[];
  servers: ServerStatusMap;
  serversLoading: boolean;
  onQuickSearch: (query: string) => void;
  banners?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  lang,
  onChangeLang,
  liveStreamers,
  recentPlayers,
  servers,
  serversLoading,
  onQuickSearch,
  banners,
  children,
}: AppShellProps) {
  const { account, myPlayers } = useAuth();
  const location = useLocation();
  const navigationType = useNavigationType();
  const mainRef = useRef<HTMLElement>(null);
  const prevPathnameRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    document.documentElement.dataset.shell = '';
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    return () => {
      delete document.documentElement.dataset.shell;
    };
  }, []);

  useEffect(() => {
    let lastSaved = 0;
    const saveScroll = () => {
      const now = Date.now();
      if (now - lastSaved < 100) return;
      lastSaved = now;
      try {
        sessionStorage.setItem(
          `copshub-scroll:${location.key}`,
          String(window.scrollY)
        );
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener('scroll', saveScroll, { passive: true });
    return () => {
      try {
        sessionStorage.setItem(
          `copshub-scroll:${location.key}`,
          String(window.scrollY)
        );
      } catch {
        // Ignore storage errors
      }
      window.removeEventListener('scroll', saveScroll);
    };
  }, [location.key]);

  useEffect(() => {
    if (prevPathnameRef.current === null) {
      prevPathnameRef.current = location.pathname;
      return;
    }

    if (prevPathnameRef.current === location.pathname) {
      return;
    }
    prevPathnameRef.current = location.pathname;

    if (navigationType === 'POP') {
      let savedY = 0;
      try {
        const raw = sessionStorage.getItem(`copshub-scroll:${location.key}`);
        savedY = raw ? Number(raw) : 0;
      } catch {
        savedY = 0;
      }
      if (!Number.isFinite(savedY) || savedY <= 0) {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        return;
      }
      const start = performance.now();
      let rafId = 0;
      const tryRestore = () => {
        const docHeight = document.documentElement.scrollHeight;
        if (
          docHeight >= savedY + window.innerHeight ||
          performance.now() - start >= 1000
        ) {
          window.scrollTo({ top: savedY, behavior: 'instant' as ScrollBehavior });
          return;
        }
        rafId = window.requestAnimationFrame(tryRestore);
      };
      rafId = window.requestAnimationFrame(tryRestore);
      return () => window.cancelAnimationFrame(rafId);
    }

    const state = location.state as { keepScroll?: boolean } | null;
    if (state?.keepScroll === true || location.hash) {
      return;
    }

    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname, location.key, location.hash, location.state, navigationType]);

  const isStreamer = myPlayers.some((p) => p.isStreamer);
  const isAdmin = Boolean(account?.isAdmin);

  return (
    <div className="min-h-dvh bg-app text-ink lg:bg-stage lg:p-3">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-accent-btn focus:px-4 focus:py-2 focus:text-[13px] focus:font-medium focus:text-accent-btn-fg"
      >
        Skip to content
      </a>

      <div className="mx-auto flex min-h-dvh w-full max-w-[1600px] flex-col bg-app lg:min-h-[calc(100dvh-1.5rem)] lg:rounded-frame lg:shadow-pop">
        <TopHeader
          recentPlayers={recentPlayers}
          liveStreamers={liveStreamers}
          servers={servers}
          serversLoading={serversLoading}
          onQuickSearch={onQuickSearch}
        />

        {banners ? <div className="px-4 lg:px-6">{banners}</div> : null}

        <div className="flex flex-1 gap-4 px-4 pt-2 lg:px-6">
          <LeftRail
            liveCount={liveStreamers.length}
            isStreamer={isStreamer}
            isAdmin={isAdmin}
          />
          <MobileBottomNav
            liveCount={liveStreamers.length}
            isStreamer={isStreamer}
            isAdmin={isAdmin}
            recentPlayers={recentPlayers}
            liveStreamers={liveStreamers}
            onQuickSearch={onQuickSearch}
          />

          <main
            id="main"
            ref={mainRef}
            tabIndex={-1}
            className="min-w-0 flex-1 pb-[calc(5.5rem+env(safe-area-inset-bottom))] focus:outline-none lg:pb-6"
          >
            {children}
          </main>
        </div>

        <footer className="mt-6 px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-[12px] text-ink-2 lg:px-6 lg:pb-6">
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 sm:justify-start">
              <span>CopsHub · Unofficial Critical Ops Tracker</span>
              <span aria-hidden="true">·</span>
              <span>
                Created by <strong className="font-medium text-ink">Katsura</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4">
              <Link
                to="/compare"
                className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                Compare
              </Link>
              <Link
                to="/tools/standing"
                className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                Standing Checker
              </Link>
              <Link
                to="/servers"
                className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                Server Status
              </Link>
              <Link
                to="/developers"
                className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                Developers
              </Link>
              <Link
                to="/terms"
                className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                Terms
              </Link>
              <Link
                to="/privacy"
                className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                Privacy
              </Link>

              <div
                className="inline-flex items-center gap-1.5"
                role="group"
                aria-label="Language selector"
              >
                {SUPPORTED_LOCALES.map((loc) => (
                  <button
                    key={loc.code}
                    type="button"
                    lang={loc.htmlLang}
                    aria-label={`${loc.shortLabel} (${loc.label})`}
                    onClick={() => onChangeLang(loc.code)}
                    title={loc.label}
                    aria-pressed={lang === loc.code}
                    className={
                      lang === loc.code
                        ? 'cursor-pointer font-semibold text-ink focus-visible:outline-2 focus-visible:outline-accent'
                        : 'cursor-pointer text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent'
                    }
                  >
                    {loc.shortLabel}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}

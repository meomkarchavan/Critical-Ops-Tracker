import { Eye, Radio, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { fetchLiveSummary, type LiveSummaryResponse } from '../lib/hubApi';

const DISMISS_STORAGE_KEY = 'cops_live_banner_dismissed_v1';

export function GlobalLiveBanner() {
  const location = useLocation();
  const [summary, setSummary] = useState<LiveSummaryResponse | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string>(() => {
    try {
      return sessionStorage.getItem(DISMISS_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetchLiveSummary();
        if (active) setSummary(res);
      } catch {
        // Non-fatal
      }
    };
    void load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Hide on /live itself or when no approved streamers are currently live
  if (location.pathname.startsWith('/live')) return null;
  if (!summary || summary.liveCount <= 0 || !summary.featured) return null;

  const bannerKey = `${summary.featured.streamerId}:${summary.liveCount}`;
  if (dismissedKey === bannerKey) return null;

  const handleDismiss = () => {
    setDismissedKey(bannerKey);
    try {
      sessionStorage.setItem(DISMISS_STORAGE_KEY, bannerKey);
    } catch {
      // ignore
    }
  };

  return (
    <div className="border-b border-emerald-500/20 bg-gradient-to-r from-[#0E151B] via-[#101C22] to-[#0E151B]">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-400 whitespace-nowrap shrink-0">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            LIVE NOW
          </span>
          <span className="truncate text-slate-200">
            <strong className="font-semibold text-white">{summary.featured.displayName}</strong>
            {summary.featured.streamTitle ? ` — ${summary.featured.streamTitle}` : ' is streaming Critical Ops'}
            {summary.liveCount > 1 && (
              <span className="ml-1.5 text-slate-400">
                (+{summary.liveCount - 1} more live)
              </span>
            )}
          </span>
          {summary.featured.viewerCount > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
              <Eye className="h-3 w-3 text-emerald-400" />
              {summary.featured.viewerCount.toLocaleString('en-US')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/live"
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 whitespace-nowrap"
          >
            <Radio className="h-3 w-3" />
            Watch on /live
          </Link>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss live banner"
            className="rounded p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

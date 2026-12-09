import { Search, ShieldCheck, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { SkeletonBlock } from '@/src/components/ui/SkeletonBlock';
import { SpecRow } from '@/src/components/ui/SpecRow';
import { StatusPill } from '@/src/components/ui/StatusPill';
import {
  fetchClanStandings,
  type ClanLeaderboardItem,
} from '@/src/lib/hubApi';

export function ClansDirectoryView() {
  const [period, setPeriod] = useState<'weekly' | 'season'>('weekly');
  const [query, setQuery] = useState('');
  const [clans, setClans] = useState<ClanLeaderboardItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchClanStandings(period)
      .then((res) => {
        if (active) setClans(res.clans ?? []);
      })
      .catch(() => {
        if (active) setClans([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  const trimmed = query.trim().toLowerCase();
  const filtered = trimmed
    ? clans.filter(
        (c) =>
          c.tag.toLowerCase().includes(trimmed) ||
          c.name.toLowerCase().includes(trimmed)
      )
    : clans;

  return (
    <div className="space-y-3">
      <PebbleCard className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">
            Clans Directory
          </h1>
          <p className="mt-0.5 text-[12px] text-ink-2">
            Search verified Critical Ops clans by tag, avg MMR, and roster activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Clan standings period"
            className="flex items-center rounded-full bg-inset p-0.5"
          >
            <button
              type="button"
              aria-pressed={period === 'weekly'}
              onClick={() => setPeriod('weekly')}
              className={
                period === 'weekly'
                  ? 'cursor-pointer rounded-full bg-surface px-3 py-1 text-[12px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent'
                  : 'cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent'
              }
            >
              Weekly
            </button>
            <button
              type="button"
              aria-pressed={period === 'season'}
              onClick={() => setPeriod('season')}
              className={
                period === 'season'
                  ? 'cursor-pointer rounded-full bg-surface px-3 py-1 text-[12px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent'
                  : 'cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent'
              }
            >
              Season
            </button>
          </div>

          <div className="flex min-w-[180px] items-center rounded-full bg-inset px-3 py-1.5 focus-within:outline-2 focus-within:outline-accent">
            <Search className="mr-2 size-3.5 shrink-0 text-ink-2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search clan tag or name..."
              aria-label="Search clans"
              className="w-full bg-transparent text-[12px] text-ink placeholder:text-ink-2 focus:outline-none"
            />
          </div>
        </div>
      </PebbleCard>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          <SkeletonBlock className="h-44 rounded-card" />
          <SkeletonBlock className="h-44 rounded-card" />
          <SkeletonBlock className="h-44 rounded-card" />
        </div>
      ) : filtered.length === 0 ? (
        <PebbleCard>
          <p className="text-[13px] text-ink-2">
            No clans matched your filter.
          </p>
        </PebbleCard>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((clan, idx) => (
            <PebbleCard key={clan.clanId} className="flex flex-col justify-between space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-row bg-inset text-ink">
                    <ShieldCheck className="size-4" strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-ink">
                      #{idx + 1} [{clan.tag}]
                    </p>
                    <p className="truncate text-[12px] text-ink-2">
                      {clan.name}
                    </p>
                  </div>
                </div>
                <StatusPill variant="win">Recruiting</StatusPill>
              </div>

              <div className="space-y-1.5">
                <SpecRow
                  label="Avg MMR"
                  value={Math.round(clan.avgMmr).toLocaleString('en-US')}
                />
                <SpecRow
                  icon={<Users className="size-3.5" />}
                  label="Members"
                  value={clan.memberCount}
                />
              </div>

              <Link
                to={`/clan/${encodeURIComponent(clan.clanId)}`}
                className="inline-flex w-full items-center justify-center rounded-row bg-inset px-3 py-2 text-[12px] font-medium text-ink transition-colors hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent"
              >
                Inspect Clan →
              </Link>
            </PebbleCard>
          ))}
        </div>
      )}
    </div>
  );
}

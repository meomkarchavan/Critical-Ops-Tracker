import { ArrowUpRight, Search, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CompeteSubNav } from '@/src/components/CompeteSubNav';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { SkeletonBlock } from '@/src/components/ui/SkeletonBlock';
import { StatusPill } from '@/src/components/ui/StatusPill';
import {
  fetchClanStandings,
  type ClanLeaderboardItem,
} from '@/src/lib/hubApi';

export function ClansDirectoryView() {
  const [period, setPeriod] = useState<'weekly' | 'season'>('weekly');
  const [query, setQuery] = useState('');
  const [minThreeMembers, setMinThreeMembers] = useState(false);
  const [sortBy, setSortBy] = useState<'members' | 'mmr'>('members');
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

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    let list = clans;
    if (minThreeMembers) {
      list = list.filter((c) => (c.memberCount ?? 0) >= 3);
    }
    if (trimmed) {
      list = list.filter(
        (c) =>
          c.tag.toLowerCase().includes(trimmed) ||
          c.name.toLowerCase().includes(trimmed)
      );
    }
    return [...list].sort((a, b) => {
      if (sortBy === 'mmr') {
        return (b.avgMmr ?? 0) - (a.avgMmr ?? 0);
      }
      const diff = (b.memberCount ?? 0) - (a.memberCount ?? 0);
      return diff !== 0 ? diff : (b.avgMmr ?? 0) - (a.avgMmr ?? 0);
    });
  }, [clans, query, minThreeMembers, sortBy]);

  return (
    <div className="space-y-3">
      <CompeteSubNav />

      <PebbleCard className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">
            Clans Directory
          </h1>
          <p className="mt-0.5 text-[12px] text-ink-2">
            Community-indexed Critical Ops clans built from synced & searched players.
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
                  ? 'cursor-pointer rounded-full bg-surface px-3 py-1 text-[12px] font-medium text-ink'
                  : 'cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium text-ink-2 hover:text-ink'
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
                  ? 'cursor-pointer rounded-full bg-surface px-3 py-1 text-[12px] font-medium text-ink'
                  : 'cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium text-ink-2 hover:text-ink'
              }
            >
              Season
            </button>
          </div>

          <button
            type="button"
            aria-pressed={minThreeMembers}
            onClick={() => setMinThreeMembers((v) => !v)}
            className={
              minThreeMembers
                ? 'cursor-pointer rounded-full bg-inset px-3 py-1.5 text-[12px] font-medium text-ink ring-1 ring-inset ring-[var(--border-highlight)]'
                : 'cursor-pointer rounded-full bg-inset px-3 py-1.5 text-[12px] font-medium text-ink-2 hover:text-ink'
            }
          >
            3+ Members
          </button>

          <select
            aria-label="Sort clans"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'members' | 'mmr')}
            className="h-8 rounded-full bg-inset px-3 text-[12px] font-medium text-ink focus:outline-none focus:ring-1 focus:ring-inset focus:ring-accent/40 cursor-pointer"
          >
            <option value="members">Sort: Indexed Players</option>
            <option value="mmr">Sort: Avg MMR</option>
          </select>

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

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-inset px-4 py-2.5 text-xs text-ink-2">
        <span>
          Clans are indexed organically from players searched, verified, or archived on CopsHub (Critical Ops has no public full-roster API). Missing teammates? Search or verify their IGNs to grow your clan&apos;s indexed roster.
        </span>
        <Link to="/" className="shrink-0 font-medium text-ink hover:underline">
          Search a Teammate →
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          <SkeletonBlock className="h-36 rounded-card" />
          <SkeletonBlock className="h-36 rounded-card" />
          <SkeletonBlock className="h-36 rounded-card" />
        </div>
      ) : filtered.length === 0 ? (
        <PebbleCard>
          <p className="text-[13px] text-ink-2">
            No clans matched your filter.
          </p>
        </PebbleCard>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((clan, idx) => {
            const members = clan.memberCount ?? 0;
            const statusLabel = members <= 1 ? 'Solo' : `${members} Members`;
            return (
              <Link
                key={clan.clanId}
                to={`/clan/${clan.clanId}`}
                className="group block focus:outline-none"
              >
                <PebbleCard className="flex h-full flex-col justify-between gap-3 transition-opacity group-hover:opacity-90">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-ink-2 tabular-nums">
                          #{idx + 1}
                        </span>
                        <span className="truncate text-sm font-semibold text-ink">
                          [{clan.tag}] {clan.name}
                        </span>
                      </div>
                      <div className="mt-1.5">
                        <StatusPill variant="neutral">{statusLabel}</StatusPill>
                      </div>
                    </div>

                    <span
                      aria-hidden
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-inset text-ink-2 transition-colors group-hover:text-ink"
                    >
                      <ArrowUpRight className="size-4" />
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-row bg-inset px-3 py-2">
                      <p className="text-[11px] text-ink-2">Avg MMR</p>
                      <p className="font-mono text-xs font-semibold text-ink tabular-nums">
                        {clan.avgMmr ? clan.avgMmr.toLocaleString('en-US') : '—'}
                      </p>
                    </div>
                    <div className="rounded-row bg-inset px-3 py-2">
                      <p className="text-[11px] text-ink-2">Indexed Players</p>
                      <p className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-ink tabular-nums">
                        <Users className="size-3 text-ink-2" />
                        {members}
                      </p>
                    </div>
                  </div>
                </PebbleCard>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

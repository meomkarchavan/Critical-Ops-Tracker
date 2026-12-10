import { ExternalLink, Shield, Trophy, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { formatDecimal, formatNumber } from '../lib/constants';
import {
  fetchEmbedClan,
  fetchEmbedPlayer,
  fetchPublicLeaderboardApi,
  type PublicClanSummary,
  type PublicLeaderboardSummary,
  type PublicPlayerSummary,
} from '../lib/hubApi';
import { RankEmblem } from './RankEmblem';

function EmbedFooter({ href, label }: { href: string; label: string }) {
  return (
    <div className="mt-3 flex items-center justify-between border-t border-white/[0.08] pt-2.5 text-[11px] text-slate-400">
      <a
        href={href || 'https://copshub.in'}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 font-semibold text-amber-400 hover:underline"
      >
        Powered by CopsHub · copshub.in
        <ExternalLink className="h-3 w-3" />
      </a>
      <span className="font-mono text-[10px] text-slate-500">{label}</span>
    </div>
  );
}

export function EmbedPlayerView() {
  const { copsUserId } = useParams<{ copsUserId: string }>();
  const [data, setData] = useState<PublicPlayerSummary | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);

  const parsedId = Number(copsUserId);

  useEffect(() => {
    if (!Number.isSafeInteger(parsedId) || parsedId <= 0) {
      setNotFound(true);
      setData(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    fetchEmbedPlayer(parsedId)
      .then((res) => {
        if (cancelled) return;
        if (res.found && res.player) {
          setData(res.player);
          setNotFound(false);
        } else {
          setData(null);
          setNotFound(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData(null);
          setNotFound(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [parsedId]);

  return (
    <div className="min-h-screen w-full bg-[#0A0D12] p-3 text-[#EDF2F7]">
      <div className="mx-auto max-w-md rounded-xl border border-white/10 bg-[#121720] p-4 shadow-xl">
        {loading ? (
          <div className="h-32 animate-pulse rounded-lg bg-white/[0.04]" />
        ) : notFound || !data ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#0A0D12] text-slate-400">
                  <User className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-display text-lg font-bold text-white">
                    {Number.isSafeInteger(parsedId) && parsedId > 0
                      ? `Player #${parsedId}`
                      : 'Player Card'}
                  </p>
                  <p className="text-xs text-slate-400">
                    Not yet archived on CopsHub
                  </p>
                </div>
              </div>
              {Number.isSafeInteger(parsedId) && parsedId > 0 && (
                <a
                  href={`/p/${parsedId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 rounded-full bg-amber-500/15 px-3 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
                >
                  View on CopsHub
                </a>
              )}
            </div>
            <EmbedFooter
              href={Number.isSafeInteger(parsedId) && parsedId > 0 ? `/p/${parsedId}` : '/'}
              label="Unarchived Profile"
            />
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <RankEmblem rank={data.rank} globalPosition={data.globalPosition} size={40} />
                <div className="min-w-0">
                  <p className="truncate font-display text-xl font-bold text-white">
                    {data.clanTag ? `[${data.clanTag}] ` : ''}
                    {data.username}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {data.rankLabel} · {data.region}
                    {data.streak ? ` · ${data.streak.count}${data.streak.type === 'win' ? 'W' : 'L'} Streak` : ''}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono text-lg font-bold text-amber-400 tabular-nums">
                  {formatNumber(data.mmr)}
                </p>
                <p className="font-mono text-[10px] uppercase text-slate-500">MMR</p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] px-2.5 py-2">
                <p className="text-[10px] text-slate-400">C-Ops Rating</p>
                <p className="font-mono text-sm font-bold text-white tabular-nums">
                  {data.avgCopsRating !== null ? formatDecimal(data.avgCopsRating, 2) : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] px-2.5 py-2">
                <p className="text-[10px] text-slate-400">Win Rate</p>
                <p className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
                  {data.winRatePct}%
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] px-2.5 py-2">
                <p className="text-[10px] text-slate-400">Ranked K/D</p>
                <p className="font-mono text-sm font-bold text-sky-400 tabular-nums">
                  {formatDecimal(data.kd, 2)}
                </p>
              </div>
            </div>

            {data.recentMatches.length > 0 && (
              <div className="mt-3 flex items-center gap-1">
                <span className="mr-1 text-[10px] font-medium text-slate-500">Form:</span>
                {data.recentMatches.slice(0, 8).map((m) => (
                  <span
                    key={m.matchId}
                    title={`${m.mapName} ${m.score} (${m.kills}/${m.deaths}/${m.assists})`}
                    className={`flex h-5 w-5 items-center justify-center rounded font-mono text-[10px] font-bold ${
                      m.won
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-red-500/15 text-red-300 border border-red-500/25'
                    }`}
                  >
                    {m.won ? 'W' : 'L'}
                  </span>
                ))}
              </div>
            )}

            <EmbedFooter href={`/p/${data.copsUserId}`} label="Live Cached Card" />
          </>
        )}
      </div>
    </div>
  );
}

export function EmbedClanView() {
  const { clanId } = useParams<{ clanId: string }>();
  const [data, setData] = useState<PublicClanSummary | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!clanId) {
      setNotFound(true);
      setData(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    fetchEmbedClan(clanId)
      .then((res) => {
        if (cancelled) return;
        if (res.found && res.clan) {
          setData(res.clan);
          setNotFound(false);
        } else {
          setData(null);
          setNotFound(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData(null);
          setNotFound(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clanId]);

  return (
    <div className="min-h-screen w-full bg-[#0A0D12] p-3 text-[#EDF2F7]">
      <div className="mx-auto max-w-md rounded-xl border border-white/10 bg-[#121720] p-4 shadow-xl">
        {loading ? (
          <div className="h-36 animate-pulse rounded-lg bg-white/[0.04]" />
        ) : notFound || !data ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#0A0D12] text-slate-400 shrink-0">
                  <Shield className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-display text-lg font-bold text-white">
                    {clanId ? `Clan ${clanId}` : 'Clan Card'}
                  </p>
                  <p className="text-xs text-slate-400">
                    Not yet indexed on CopsHub
                  </p>
                </div>
              </div>
              <a
                href="/clans"
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 rounded-full bg-amber-500/15 px-3 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
              >
                Browse Clans
              </a>
            </div>
            <EmbedFooter href="/clans" label="Clan Scouting Card" />
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-500/35 bg-amber-500/10 font-mono text-xs font-bold text-amber-400 shrink-0">
                  {data.clan.tag}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-display text-xl font-bold text-white">
                    {data.clan.name}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {data.clan.memberCount} members · {data.clan.region}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono text-lg font-bold text-amber-400 tabular-nums">
                  {formatNumber(data.clan.avgMmr)}
                </p>
                <p className="font-mono text-[10px] uppercase text-slate-500">Avg MMR</p>
              </div>
            </div>

            {data.topMembers.length > 0 && (
              <div className="mt-3 divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#0A0D12] px-3 py-1">
                {data.topMembers.slice(0, 5).map((m) => (
                  <div key={m.copsUserId} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="truncate font-medium text-slate-200">{m.username}</span>
                    <span className="font-mono text-[11px] text-amber-400 tabular-nums">
                      {formatNumber(m.currentMmr)} MMR
                    </span>
                  </div>
                ))}
              </div>
            )}

            {data.bestMap && (
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                  <Shield className="h-3 w-3" />
                  Best Map: {data.bestMap.mapName} ({data.bestMap.winRatePct}%)
                </span>
                {data.banWorthyMap && (
                  <span className="text-red-300">
                    Weak: {data.banWorthyMap.mapName} ({data.banWorthyMap.winRatePct}%)
                  </span>
                )}
              </div>
            )}

            <EmbedFooter
              href={`/clan/${encodeURIComponent(data.clan.id)}`}
              label="Clan Scouting Card"
            />
          </>
        )}
      </div>
    </div>
  );
}

export function EmbedLeaderboardView() {
  const [searchParams] = useSearchParams();
  const region = (searchParams.get('region') ?? '').toUpperCase();
  const limit = Math.min(Math.max(Number(searchParams.get('limit') ?? 10) || 10, 1), 25);

  const [data, setData] = useState<PublicLeaderboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchPublicLeaderboardApi(region || undefined, limit)
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load leaderboard.'));
  }, [region, limit]);

  return (
    <div className="min-h-screen w-full bg-[#0A0D12] p-3 text-[#EDF2F7]">
      <div className="mx-auto max-w-lg rounded-xl border border-white/10 bg-[#121720] p-4 shadow-xl">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <h1 className="font-display text-lg font-bold text-white">
              Critical Ops {region && region !== 'ALL' ? `${region} ` : ''}Leaderboard
            </h1>
          </div>
          <span className="font-mono text-[10px] text-slate-400">TOP {limit}</span>
        </div>

        {error ? (
          <div className="mt-3 rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-center text-xs text-slate-300">
            Leaderboard temporarily unavailable. Open CopsHub to view live rankings.
          </div>
        ) : !data ? (
          <div className="mt-3 h-40 animate-pulse rounded-lg bg-white/[0.04]" />
        ) : data.entries.length === 0 ? (
          <div className="mt-3 rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-center space-y-2">
            <p className="text-xs font-medium text-slate-300">
              No tracked players in {region && region !== 'ALL' ? `${region} ` : 'this '}region yet.
            </p>
            <a
              href="/leaderboards"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
            >
              View Global Leaderboards
            </a>
          </div>
        ) : (
          <div className="mt-2 divide-y divide-white/[0.05]">
            {data.entries.map((row) => (
              <div key={row.copsUserId} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 font-mono text-[11px] font-bold text-slate-500 tabular-nums">
                    #{row.position}
                  </span>
                  <span className="truncate font-medium text-white">
                    {row.clanTag ? `[${row.clanTag}] ` : ''}
                    {row.username}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] tabular-nums">
                  {row.avgCopsRating !== null && (
                    <span className="text-sky-400">{formatDecimal(row.avgCopsRating, 2)}★</span>
                  )}
                  <span className="font-bold text-amber-400">{formatNumber(row.mmr)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <EmbedFooter
          href={region === 'IN' ? '/leaderboards/india' : '/leaderboards/community'}
          label="Cached 120s"
        />
      </div>
    </div>
  );
}

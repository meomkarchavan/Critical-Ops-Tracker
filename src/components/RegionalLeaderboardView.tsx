import { ArrowUpRight, CheckCircle2, Globe, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDecimal, formatNumber } from '../lib/constants';
import { fetchPublicLeaderboardApi, type PublicLeaderboardSummary } from '../lib/hubApi';
import { REGIONAL_LEADERBOARD_CONFIGS } from '../lib/phase3bHelpers';
import { RankEmblem } from './RankEmblem';

interface RegionalLeaderboardViewProps {
  regionSlug: 'india' | 'sea' | 'eu' | 'na';
}

export function RegionalLeaderboardView({ regionSlug }: RegionalLeaderboardViewProps) {
  const cfg = REGIONAL_LEADERBOARD_CONFIGS[regionSlug] ?? REGIONAL_LEADERBOARD_CONFIGS.india;
  const [data, setData] = useState<PublicLeaderboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchPublicLeaderboardApi(cfg.regionCode, 50)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cfg.regionCode]);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
              <Globe className="h-3.5 w-3.5" />
              Regional Standings · {cfg.label}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-white">
              {cfg.h1}
            </h1>
            <p className="mt-1 max-w-2xl text-xs text-slate-400">{cfg.seoDescription}</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {Object.values(REGIONAL_LEADERBOARD_CONFIGS).map((r) => (
              <Link
                key={r.slug}
                to={`/leaderboards/${r.slug}`}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  r.slug === cfg.slug
                    ? 'bg-amber-500 text-[#0A0D12]'
                    : 'border border-white/10 bg-[#0A0D12] text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {r.regionCode}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#121720]">
        {loading ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-white/[0.04]" />
            ))}
          </div>
        ) : !data || data.entries.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <Trophy className="mx-auto h-8 w-8 text-slate-600" />
            <p className="text-sm font-semibold text-white">
              No verified {cfg.label} players archived yet
            </p>
            <p className="mx-auto max-w-md text-xs text-slate-400">
              Verify your Critical Ops IGN in your Account page and select {cfg.label} to claim #1 on
              the {cfg.h1}.
            </p>
            <Link
              to="/account"
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400"
            >
              Verify Your IGN
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <>
            <div className="block sm:hidden divide-y divide-white/[0.06]">
              {data.entries.map((row) => (
                <div key={row.copsUserId} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-bold text-slate-400 tabular-nums shrink-0">
                        #{row.position}
                      </span>
                      <RankEmblem rank={row.rank} size={22} />
                      <Link
                        to={`/p/${row.copsUserId}`}
                        className="inline-flex items-center gap-1.5 font-semibold text-sm text-white hover:text-amber-400 truncate"
                      >
                        {row.clanTag ? (
                          <span className="font-mono text-amber-400">[{row.clanTag}]</span>
                        ) : null}
                        <span className="truncate">{row.username}</span>
                        {row.isVerified && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                      </Link>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0">{row.rankLabel}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#0F141C] px-3 py-2 text-xs">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">MMR</div>
                      <div className="font-mono font-bold text-amber-400 tabular-nums">
                        {formatNumber(row.mmr)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">Rating</div>
                      <div className="font-mono text-sky-400 tabular-nums">
                        {row.avgCopsRating !== null ? formatDecimal(row.avgCopsRating, 2) : '—'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">W / L</div>
                      <div className="font-mono text-slate-300 tabular-nums">
                        {row.rankedWins}W / {row.rankedLosses}L
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#0F141C] text-slate-400">
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Player</th>
                    <th className="px-4 py-3">Rank</th>
                    <th className="px-4 py-3 text-right">MMR</th>
                    <th className="px-4 py-3 text-right">C-Ops Rating</th>
                    <th className="px-4 py-3 text-right">W / L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {data.entries.map((row) => (
                    <tr key={row.copsUserId} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-3 font-mono font-bold text-slate-400 tabular-nums">
                        #{row.position}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/p/${row.copsUserId}`}
                          className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-amber-400"
                        >
                          {row.clanTag ? (
                            <span className="font-mono text-amber-400">[{row.clanTag}]</span>
                          ) : null}
                          <span>{row.username}</span>
                          {row.isVerified && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <div className="inline-flex items-center gap-2">
                          <RankEmblem rank={row.rank} size={22} />
                          <span className="text-slate-300">{row.rankLabel}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-amber-400 tabular-nums">
                        {formatNumber(row.mmr)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sky-400 tabular-nums">
                        {row.avgCopsRating !== null ? formatDecimal(row.avgCopsRating, 2) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums">
                        {row.rankedWins}W / {row.rankedLosses}L
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

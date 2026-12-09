import { ChevronRight, Download, ExternalLink, Swords, Video, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import {
  formatDecimal,
  formatNumber,
  formatRelativeTimestamp,
  getGameModeName,
  getMapName,
} from '../../lib/constants';
import { fetchPlayerMatches, getHumanErrorMessage } from '../../lib/copsApi';
import { triggerPlayerHistoryDownload } from '../../lib/hubApi';
import { useI18n } from '../../lib/i18n';
import type { MatchHistoryEntry } from '../../lib/types';
import { ApiBanner } from '../ApiBanner';
import { PebbleCard } from '../ui/PebbleCard';
import { SkeletonBlock } from '../ui/SkeletonBlock';
import { StatusPill } from '../ui/StatusPill';
import type { PlayerProfileOutletContext } from './PlayerProfileLayout';

export function ProfileMatchesTab() {
  const { profile, overviewInsights, onNotify } = useOutletContext<PlayerProfileOutletContext>();
  const { getIdToken } = useAuth();
  const { t } = useI18n();
  const userId = profile.basic_info.user_id;

  const [matches, setMatches] = useState<MatchHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ title: string; message: string; code: string } | null>(null);
  const [filter, setFilter] = useState<'all' | 'ranked' | 'casual'>('all');
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);

  const handleExport = async (format: 'csv' | 'json') => {
    setExportingFormat(format);
    try {
      const token = await getIdToken();
      await triggerPlayerHistoryDownload(userId, format, token);
      onNotify(`Downloaded ${profile.basic_info.name} match archive (${format.toUpperCase()}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to export match history.');
    } finally {
      setExportingFormat(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchPlayerMatches(userId)
      .then((res) => {
        if (!cancelled) setMatches(res);
      })
      .catch((err) => {
        if (!cancelled) setError(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const ratingsByMatchId = useMemo(() => {
    const map: Record<
      string,
      NonNullable<NonNullable<typeof overviewInsights>['ratingOverview']>['recentRatings'][number]
    > = {};
    for (const r of overviewInsights?.ratingOverview?.recentRatings ?? []) {
      map[r.matchId] = r;
    }
    return map;
  }, [overviewInsights?.ratingOverview?.recentRatings]);
  const archivedById = useMemo(() => {
    const map = new Map<string, (NonNullable<typeof overviewInsights>['archivedMatches'])[number]>();
    for (const m of overviewInsights?.archivedMatches ?? []) {
      map.set(m.matchId, m);
    }
    return map;
  }, [overviewInsights?.archivedMatches]);
  const vodLinks = overviewInsights?.matchVodLinks ?? {};

  // Merge live API matches with any archived matches not in the latest live window
  const combinedMatches = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      id: string;
      mapId: number;
      gameType: number;
      gameModeId: number;
      endedAt: number;
      won?: boolean;
      scoreText?: string;
      kills?: number;
      deaths?: number;
      assists?: number;
    }> = [];

    for (const m of matches) {
      seen.add(m.id);
      const arch = archivedById.get(m.id);
      list.push({
        id: m.id,
        mapId: m.map_id,
        gameType: m.game_type,
        gameModeId: m.game_mode_id,
        endedAt: m.ended_at ?? 0,
        won: arch?.won,
        scoreText: arch
          ? `${arch.team === 0 ? arch.scoreTeam0 : arch.scoreTeam1}–${arch.team === 0 ? arch.scoreTeam1 : arch.scoreTeam0}`
          : undefined,
        kills: arch?.kills,
        deaths: arch?.deaths,
        assists: arch?.assists,
      });
    }

    for (const arch of overviewInsights?.archivedMatches ?? []) {
      if (seen.has(arch.matchId)) continue;
      list.push({
        id: arch.matchId,
        mapId: arch.mapId,
        gameType: arch.gameType,
        gameModeId: arch.gameModeId,
        endedAt: arch.endedAt,
        won: arch.won,
        scoreText: `${arch.team === 0 ? arch.scoreTeam0 : arch.scoreTeam1}–${arch.team === 0 ? arch.scoreTeam1 : arch.scoreTeam0}`,
        kills: arch.kills,
        deaths: arch.deaths,
        assists: arch.assists,
      });
    }

    return list.sort((a, b) => b.endedAt - a.endedAt);
  }, [matches, archivedById, overviewInsights?.archivedMatches]);

  const filtered = useMemo(() => {
    if (filter === 'all') return combinedMatches;
    const targetType = filter === 'ranked' ? 1 : 2;
    return combinedMatches.filter((m) => m.gameType === targetType);
  }, [combinedMatches, filter]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-white">
            {t('profile_matches_title')}
          </h2>
          <p className="text-xs text-slate-400">{t('profile_matches_subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121720] p-1">
            {(['all', 'ranked', 'casual'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  filter === f ? 'bg-amber-500 text-[#0A0D12]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#121720] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/40 hover:text-amber-400 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingFormat === 'csv' ? 'Exporting...' : t('profile_export_csv')}
          </button>

          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => handleExport('json')}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#121720] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500/40 hover:text-amber-400 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingFormat === 'json' ? 'Exporting...' : t('profile_export_json')}
          </button>
        </div>
      </div>

      {error ? (
        <ApiBanner title={error.title} message={error.message} code={error.code} />
      ) : loading && combinedMatches.length === 0 ? (
        <div className="space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-16 rounded-row" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        !overviewInsights?.isRegistered ? (
          <PebbleCard className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-accent-text" strokeWidth={1.75} />
              <h3 className="text-[15px] font-medium text-ink">
                No Archived Matches Yet
              </h3>
            </div>
            <p className="text-[13px] text-ink-2">
              Claim this IGN in 30s to auto-archive every match &amp; unlock MMR graphs.
            </p>
            <Link
              to="/account"
              className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Claim IGN
              <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
            </Link>
          </PebbleCard>
        ) : (
          <PebbleCard className="px-4 py-12 text-center text-[13px] text-ink-2">
            <Swords className="mx-auto mb-2 size-6 text-ink-2" strokeWidth={1.75} />
            No matches found for this filter.
          </PebbleCard>
        )
      ) : (
        <PebbleCard className="space-y-2 p-3">
          {filtered.map((m) => {
            const rating = ratingsByMatchId[m.id];
            const vod = vodLinks[m.id];
            return (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-row bg-inset px-4 py-3 transition-colors hover:bg-inset/80"
              >
                <Link
                  to={`/match/${m.id}?viewer=${userId}`}
                  className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <div className="min-w-[140px]">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-ink">
                        {getMapName(m.mapId)}
                      </span>
                      {typeof m.won === 'boolean' && (
                        <StatusPill variant={m.won ? 'win' : 'loss'}>
                          {m.won ? 'Win' : 'Loss'}
                        </StatusPill>
                      )}
                      {m.scoreText && (
                        <span className="font-mono text-[12px] tabular-nums text-ink-2">
                          {m.scoreText}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-2">
                      {m.gameType === 1 ? 'Ranked' : 'Casual'} · {getGameModeName(m.gameModeId)} ·{' '}
                      {formatRelativeTimestamp(m.endedAt)}
                    </p>
                  </div>

                  {typeof m.kills === 'number' && (
                    <div className="font-mono text-[12px] tabular-nums">
                      <span className="font-semibold text-ink">
                        {m.kills}/{m.deaths}/{m.assists}
                      </span>
                      <span className="ml-1.5 text-ink-2">K/D/A</span>
                    </div>
                  )}

                  {rating && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums">
                      <span
                        className={`font-semibold ${
                          rating.finalRating >= 1.15
                            ? 'text-emerald-400'
                            : rating.finalRating >= 0.9
                              ? 'text-amber-400'
                              : 'text-red-400'
                        }`}
                      >
                        {formatDecimal(rating.finalRating, 2)} Rating
                      </span>
                      <span className="text-slate-300">{Math.round(rating.adr)} ADR</span>
                      {rating.lobbyAvgMmr && (
                        <span className="text-slate-400">
                          Lobby {formatNumber(rating.lobbyAvgMmr)} MMR
                        </span>
                      )}
                      {rating.isIncomplete && (
                        <span className="text-amber-300">Short / Left</span>
                      )}
                    </div>
                  )}
                </Link>

                <div className="flex items-center gap-3 shrink-0">
                  {vod && (
                    <a
                      href={vod.deepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                    >
                      <Video className="h-3 w-3" />
                      VOD ({vod.offsetFormatted})
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <Link
                    to={`/match/${m.id}?viewer=${userId}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-amber-400"
                  >
                    Scoreboard
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            );
          })}
        </PebbleCard>
      )}
    </section>
  );
}

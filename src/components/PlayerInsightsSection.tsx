import {
  AlertTriangle,
  Award,
  Check,
  Copy,
  Download,
  Flame,
  Gamepad2,
  Keyboard,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../lib/AuthContext';
import { formatDecimal, formatNumber, formatRelativeTimestamp, getRankLabel } from '../lib/constants';
import {
  archivePlayerGoalApi,
  createPlayerGoalApi,
  fetchPlayerInsights,
  syncCommunityPlayer,
  type MatchVodLink,
  type PlayerInsightsResponse,
} from '../lib/hubApi';
import type { Profile } from '../lib/types';

interface PlayerInsightsSectionProps {
  profile: Profile;
  onSelectPlayerId: (userId: number) => void;
  onOpenAccount?: () => void;
  onVodLinksLoaded?: (links: Record<string, MatchVodLink>) => void;
  onNotify: (msg: string) => void;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function renderDeviceIcon(device: string) {
  if (device === 'Keyboard & Mouse') return <Keyboard className="h-4 w-4 text-sky-400" />;
  if (device === 'Gamepad') return <Gamepad2 className="h-4 w-4 text-amber-400" />;
  return <Smartphone className="h-4 w-4 text-emerald-400" />;
}

export function PlayerInsightsSection({
  profile,
  onSelectPlayerId,
  onOpenAccount,
  onVodLinksLoaded,
  onNotify,
}: PlayerInsightsSectionProps) {
  const { firebaseUser, myPlayers, signInWithGoogle, getIdToken } = useAuth();
  const [insights, setInsights] = useState<PlayerInsightsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showWrapped, setShowWrapped] = useState(false);

  // Personal Goal form state
  const [goalMetric, setGoalMetric] = useState<'mmr' | 'kd' | 'cops_rating' | 'kills'>('mmr');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalBusy, setGoalBusy] = useState(false);

  const userId = profile.basic_info.user_id;
  const isVerifiedOwner = myPlayers.some((p) => p.copsUserId === userId && p.isVerified);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPlayerInsights(userId);
      setInsights(data);
      if (data.matchVodLinks && onVodLinksLoaded) {
        onVodLinksLoaded(data.matchVodLinks);
      }
    } catch {
      setInsights(null);
    } finally {
      setLoading(false);
    }
  }, [userId, onVodLinksLoaded]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const handleCreateGoal = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    const numTarget = Number(goalTarget);
    if (!token || !Number.isFinite(numTarget) || numTarget <= 0) return;
    setGoalBusy(true);
    try {
      await createPlayerGoalApi(token, {
        copsUserId: userId,
        metric: goalMetric,
        targetValue: numTarget,
      });
      setGoalTarget('');
      await loadInsights();
      onNotify('Personal goal saved with ETA tracking.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create goal.');
    } finally {
      setGoalBusy(false);
    }
  };

  const handleArchiveGoal = async (goalId: number) => {
    const token = await getIdToken();
    if (!token) return;
    setGoalBusy(true);
    try {
      await archivePlayerGoalApi(token, goalId);
      await loadInsights();
      onNotify('Goal archived.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to archive goal.');
    } finally {
      setGoalBusy(false);
    }
  };

  const handleManualSync = async () => {
    const token = await getIdToken();
    if (!token) {
      await signInWithGoogle();
      return;
    }
    setSyncing(true);
    try {
      const res = await syncCommunityPlayer(token, userId);
      await loadInsights();
      onNotify(`Synced ${res.sync.username} · ${res.sync.newMatchesSaved} new matches archived.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to sync right now.');
    } finally {
      setSyncing(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const downloadShareCard = (format: 'story' | 'card') => {
    const width = format === 'story' ? 1080 : 1200;
    const height = format === 'story' ? 1920 : 630;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background obsidian gradient
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#0A0D12');
    bg.addColorStop(1, '#141B26');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Top tactical amber accent bar
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, 0, width, 12);

    // Subtle geometric border
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, width - 96, height - 96);

    const padX = 92;
    let y = format === 'story' ? 170 : 128;

    ctx.fillStyle = '#F59E0B';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(
      format === 'story' ? 'C-OPS TRACKER · SEASON WRAPPED' : 'C-OPS TRACKER · PROFILE CARD',
      padX,
      y
    );

    y += format === 'story' ? 105 : 74;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${format === 'story' ? 84 : 64}px system-ui, sans-serif`;
    const tag = profile.clan?.basic_info?.tag ? `[${profile.clan.basic_info.tag}] ` : '';
    ctx.fillText(`${tag}${profile.basic_info.name}`.slice(0, 22), padX, y);

    y += 52;
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 32px monospace';
    const rankStr = getRankLabel(profile.stats.ranked.rank, profile.stats.ranked.placement_matches_left);
    ctx.fillText(
      `${rankStr}  ·  ${formatNumber(profile.stats.ranked.mmr)} MMR  ·  Level ${profile.basic_info.player_level.level}`,
      padX,
      y
    );

    const wrapped = insights?.wrapped;
    const metrics: Array<[string, string]> = [
      ['WIN / LOSS', `${profile.stats.ranked.wins}W / ${profile.stats.ranked.losses}L`],
      ['BEST MAP', wrapped?.bestMap ?? '—'],
      ['TOP WEAPON', wrapped?.topWeapon ?? '—'],
      ['HIGHEST KILLS', wrapped ? `${wrapped.highestKillGame} Kills` : '—'],
      ['BEST STREAK', wrapped ? `${wrapped.longestWinStreak} Wins` : '—'],
      [
        'RELIABILITY',
        insights ? `${insights.reliability.score}%` : '—',
      ],
    ];

    const cols = format === 'story' ? 2 : 3;
    const boxW = Math.floor((width - padX * 2 - (cols - 1) * 28) / cols);
    const boxH = format === 'story' ? 210 : 132;
    const startY = format === 'story' ? 460 : 300;

    metrics.forEach(([label, val], idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = padX + col * (boxW + 28);
      const by = startY + row * (boxH + 28);

      ctx.fillStyle = '#121720';
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.fillText(label, bx + 28, by + 50);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold ${format === 'story' ? 46 : 34}px monospace`;
      ctx.fillText(val.slice(0, 16), bx + 28, by + (format === 'story' ? 132 : 98));
    });

    if (format === 'story' && insights?.autoInsights?.length) {
      ctx.fillStyle = '#F59E0B';
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.fillText('MATCH INSIGHTS', padX, 1260);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '28px system-ui, sans-serif';
      insights.autoInsights.slice(0, 3).forEach((line, idx) => {
        ctx.fillText(`• ${line.slice(0, 56)}`, padX, 1325 + idx * 54);
      });
    }

    ctx.fillStyle = '#64748B';
    ctx.font = '600 24px monospace';
    ctx.fillText(
      `c-ops-tracker · /p/${userId}`,
      padX,
      height - 84
    );

    const link = document.createElement('a');
    link.download = `cops-tracker-${profile.basic_info.name}-${format}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    onNotify(`Downloaded ${format === 'story' ? 'Instagram Story (1080x1920)' : 'Share Card (1200x630)'}.`);
  };

  if (loading) {
    return (
      <section className="h-44 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
    );
  }

  const bioUrl = `${window.location.origin}/p/${userId}`;
  const badgeUrl = `${window.location.origin}/api/badge/${userId}.svg`;

  if (!insights || !insights.isRegistered) {
    return (
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold text-white">
              Unlock Permanent Match Archive, C-Ops Rating & Goals
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-400">
              Is <span className="font-semibold text-white">{profile.basic_info.name}</span> your
              account? Claim and verify IGN ownership in your Account page to automatically archive
              matches in PostgreSQL and unlock C-Ops Rating, Consistency Score, Personal Goals with
              ETA, MMR graphs, and Season Wrapped cards.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={firebaseUser ? onOpenAccount : signInWithGoogle}
              className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" />
              {firebaseUser ? 'Verify IGN in Account' : 'Sign In & Verify IGN'}
            </button>
            <button
              type="button"
              onClick={() => downloadShareCard('card')}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-white hover:border-amber-500/40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Share Card
            </button>
          </div>
        </div>
      </section>
    );
  }

  // Build SVG polyline points for MMR History
  const pts = insights.mmrHistory;
  const minMmr = pts.length > 0 ? Math.min(...pts.map((p) => p.mmr)) - 20 : 0;
  const maxMmr = pts.length > 0 ? Math.max(...pts.map((p) => p.mmr)) + 20 : 100;
  const mmrSpan = Math.max(1, maxMmr - minMmr);
  const chartW = 540;
  const chartH = 140;
  const polylinePoints = pts
    .map((p, idx) => {
      const x = pts.length === 1 ? chartW / 2 : (idx / (pts.length - 1)) * (chartW - 24) + 12;
      const y = chartH - 16 - ((p.mmr - minMmr) / mmrSpan) * (chartH - 32);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section className="space-y-6">
      {/* Header + Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-white">
            Archived Telemetry & Performance Insights
          </h2>
          <p className="text-xs text-slate-400">
            Computed from {formatNumber(insights.wrapped.archivedMatches)} archived matches &{' '}
            {insights.mmrHistory.length} saved MMR snapshots
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={handleManualSync}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#121720] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-400 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync Matches
          </button>
          <button
            type="button"
            onClick={() => setShowWrapped((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" />
            {showWrapped ? 'Hide Season Wrapped' : 'Season Wrapped & Share'}
          </button>
        </div>
      </div>

      {/* Gentle Tilt Alert */}
      {insights.tiltAlert && (
        <div className="flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            {insights.tiltAlert.lossStreak} consecutive losses in archived matches — consider a short reset or warm-up round before queuing ranked again.
          </span>
        </div>
      )}

      {/* Season Wrapped & Shareable Cards Drawer */}
      {showWrapped && (
        <div className="rounded-xl border border-amber-500/30 bg-[#121720] p-6 space-y-5">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <p className="text-xs font-semibold text-amber-400">Season Wrapped Recap</p>
              <h3 className="font-display text-3xl font-bold text-white">
                {profile.basic_info.name} · Archive Highlights
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadShareCard('story')}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download IG Story (1080×1920)
              </button>
              <button
                type="button"
                onClick={() => downloadShareCard('card')}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white hover:border-amber-500/40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download Share Card
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <p className="text-[11px] text-slate-400">Archived Matches</p>
              <p className="font-mono text-xl font-semibold text-white tabular-nums">
                {insights.wrapped.archivedMatches}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Best Map</p>
              <p className="font-mono text-lg font-semibold text-emerald-400">
                {insights.wrapped.bestMap}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Top Weapon</p>
              <p className="font-mono text-lg font-semibold text-white">
                {insights.wrapped.topWeapon}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Best Kill Game</p>
              <p className="font-mono text-xl font-semibold text-amber-400 tabular-nums">
                {insights.wrapped.highestKillGame}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Best Win Streak</p>
              <p className="font-mono text-xl font-semibold text-white tabular-nums">
                {insights.wrapped.longestWinStreak}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Peak Tracked MMR</p>
              <p className="font-mono text-xl font-semibold text-white tabular-nums">
                {formatNumber(insights.wrapped.peakMmr)}
              </p>
            </div>
          </div>

          {/* Bio Link & Embeddable Dynamic SVG Badge */}
          <div className="grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-4 lg:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-200">Shareable Bio Link & Embeddable Badge</p>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={bioUrl}
                  className="h-9 flex-1 rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => copyText('bio', bioUrl)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/15 px-3 text-xs text-white hover:border-amber-500/40 cursor-pointer"
                >
                  {copiedKey === 'bio' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy Link
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={badgeUrl}
                  className="h-9 flex-1 rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => copyText('badge', badgeUrl)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/15 px-3 text-xs text-white hover:border-amber-500/40 cursor-pointer"
                >
                  {copiedKey === 'badge' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy SVG
                </button>
              </div>
            </div>
            <div className="flex items-center justify-start lg:justify-end">
              <img
                src={badgeUrl}
                alt={`${profile.basic_info.name} live profile badge`}
                className="max-w-full rounded-lg border border-white/[0.08]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Phase 1.1 & 1.3: C-Ops Rating, Consistency Score, 20-Match Sparkline & Streaks */}
      {(insights.ratingOverview || insights.goalsProgress) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-xl border border-amber-500/25 bg-[#121720] p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-amber-400">C-Ops Rating (20-Match)</p>
                <p className="mt-1 font-mono text-4xl font-bold text-white tabular-nums">
                  {insights.ratingOverview?.avgCopsRating !== null &&
                  insights.ratingOverview?.avgCopsRating !== undefined
                    ? formatDecimal(insights.ratingOverview.avgCopsRating, 2)
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Normalized around 1.00 · Lobby MMR adjusted
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-400">Consistency</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  {insights.ratingOverview?.consistencyScore !== null &&
                  insights.ratingOverview?.consistencyScore !== undefined
                    ? `${insights.ratingOverview.consistencyScore}/100`
                    : '—'}
                </p>
                <p className="text-xs font-medium text-slate-300">
                  {insights.ratingOverview?.consistencyTier ?? 'Need 3+ ranked'}
                </p>
              </div>
            </div>

            {/* 20-Match Rating Sparkline */}
            {insights.ratingOverview && insights.ratingOverview.recentRatings.length >= 2 && (() => {
              const rev = [...insights.ratingOverview!.recentRatings].reverse();
              const sw = 320;
              const sh = 56;
              const ptsStr = rev
                .map((r, idx) => {
                  const x = (idx / (rev.length - 1)) * (sw - 12) + 6;
                  const clamped = Math.max(0.4, Math.min(1.8, r.finalRating));
                  const y = sh - 8 - ((clamped - 0.4) / 1.4) * (sh - 16);
                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                })
                .join(' ');
              const baselineY = sh - 8 - ((1.0 - 0.4) / 1.4) * (sh - 16);
              return (
                <div className="mt-4 border-t border-white/[0.06] pt-3">
                  <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Last {rev.length} rated matches</span>
                    <span className="font-mono">1.00 avg baseline</span>
                  </div>
                  <svg viewBox={`0 0 ${sw} ${sh}`} className="h-14 w-full overflow-visible">
                    <line
                      x1="6"
                      y1={baselineY}
                      x2={sw - 6}
                      y2={baselineY}
                      stroke="rgba(255,255,255,0.14)"
                      strokeDasharray="3 3"
                    />
                    <polyline
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={ptsStr}
                    />
                    {rev.map((r, idx) => {
                      const x = (idx / (rev.length - 1)) * (sw - 12) + 6;
                      const clamped = Math.max(0.4, Math.min(1.8, r.finalRating));
                      const y = sh - 8 - ((clamped - 0.4) / 1.4) * (sh - 16);
                      return (
                        <circle
                          key={r.matchId}
                          cx={x}
                          cy={y}
                          r="2.8"
                          fill={r.isIncomplete ? '#64748B' : r.won ? '#34D399' : '#F87171'}
                        >
                          <title>{`${r.finalRating.toFixed(2)} rating · ${r.kills}/${r.deaths}/${r.assists} (${r.adr} ADR)${r.isIncomplete ? ' [Left/Short]' : ''}`}</title>
                        </circle>
                      );
                    })}
                  </svg>
                </div>
              );
            })()}
          </div>

          {/* Streaks & Next Milestones */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-7 flex flex-col justify-between gap-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-3">
                <p className="text-[11px] text-slate-400">Daily Play Streak</p>
                <p className="mt-1 font-mono text-xl font-bold text-amber-400 tabular-nums">
                  {insights.goalsProgress?.streaks.dailyPlayStreak ?? 0}d
                </p>
                <p className="text-[10px] text-slate-500">
                  Best: {insights.goalsProgress?.streaks.bestDailyPlayStreak ?? 0}d
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-3">
                <p className="text-[11px] text-slate-400">Active Win Streak</p>
                <p className="mt-1 font-mono text-xl font-bold text-emerald-400 tabular-nums">
                  {insights.goalsProgress?.streaks.winStreak ?? 0}W
                </p>
                <p className="text-[10px] text-slate-500">
                  Best: {insights.goalsProgress?.streaks.bestWinStreak ?? 0}W
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-3 col-span-2">
                <p className="text-[11px] text-slate-400">Next Milestones</p>
                {insights.goalsProgress && insights.goalsProgress.milestones.length > 0 ? (
                  <div className="mt-1.5 space-y-1">
                    {insights.goalsProgress.milestones.slice(0, 2).map((ms) => (
                      <div key={ms.key} className="flex items-center justify-between text-xs">
                        <span className="text-slate-200 truncate">{ms.label}</span>
                        <span className="font-mono text-amber-400 tabular-nums shrink-0 ml-2">
                          {ms.remaining > 0 ? `${formatNumber(ms.remaining)} left` : 'Reached!'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-slate-500">Sync matches to compute milestones.</p>
                )}
              </div>
            </div>

            {/* Personal Goals with ETA */}
            <div className="border-t border-white/[0.06] pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Target className="h-4 w-4 text-amber-400" />
                  <h3 className="font-display text-lg font-bold text-white">
                    Personal Goals & Projected ETA
                  </h3>
                </div>
                {isVerifiedOwner && (
                  <form onSubmit={handleCreateGoal} className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={goalMetric}
                      onChange={(e) => setGoalMetric(e.target.value as typeof goalMetric)}
                      className="h-8 rounded-md border border-white/10 bg-[#0A0D12] px-2 text-xs text-white"
                    >
                      <option value="mmr">Target MMR</option>
                      <option value="kd">Target K/D</option>
                      <option value="cops_rating">Target C-Ops Rating</option>
                      <option value="kills">Target Ranked Kills</option>
                    </select>
                    <input
                      type="number"
                      step="any"
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(e.target.value)}
                      placeholder="Value"
                      className="h-8 w-24 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 font-mono text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={goalBusy || !goalTarget}
                      className="inline-flex h-8 items-center gap-1 rounded-md bg-amber-500 px-2.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Goal
                    </button>
                  </form>
                )}
              </div>

              {!insights.goalsProgress || insights.goalsProgress.goals.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isVerifiedOwner
                    ? 'Set a target MMR, K/D, C-Ops Rating, or Kills goal above to track your ETA from daily snapshots.'
                    : 'No active goals set by this player yet.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {insights.goalsProgress.goals.map((g) => (
                    <div key={g.id} className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold uppercase text-white">
                          {g.metric.replace('_', ' ')} →{' '}
                          <span className="font-mono text-amber-400">{g.targetValue}</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-300 tabular-nums">
                            Now: {g.currentValue} ({g.progressPct}%)
                          </span>
                          {isVerifiedOwner && (
                            <button
                              type="button"
                              onClick={() => handleArchiveGoal(g.id)}
                              title="Archive goal"
                              className="text-slate-500 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full bg-amber-500 transition-all"
                          style={{ width: `${Math.min(100, g.progressPct)}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-400">{g.eta.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4-Metric Insights Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Recent Form (Last {insights.form.sampleSize})</span>
            <Flame
              className={`h-4 w-4 ${
                insights.form.status === 'Hot'
                  ? 'text-emerald-400'
                  : insights.form.status === 'Cold'
                    ? 'text-red-400'
                    : 'text-amber-400'
              }`}
            />
          </div>
          <p className="mt-1.5 font-display text-2xl font-bold text-white">
            {insights.form.status} ·{' '}
            <span className="font-mono text-xl tabular-nums">{formatDecimal(insights.form.kd)} K/D</span>
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
            {insights.form.winRate}% WR vs {formatDecimal(insights.form.seasonKd)} season K/D
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
          <p className="text-xs text-slate-400">Reliability Score</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
            {insights.reliability.score}%
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
            {insights.reliability.completed} completed · {insights.reliability.leftCount} left early
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
          <p className="text-xs text-slate-400">Community Standing (Estimate)</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-amber-400 tabular-nums">
            {insights.estimatedPercentile !== null ? `Top ${insights.estimatedPercentile}%` : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            Estimated among tracked community players
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
          <p className="text-xs text-slate-400">Next Rank Cutoff (Estimate)</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
            {insights.nextRankEstimate ? `~${formatNumber(insights.nextRankEstimate.mmrNeeded)} MMR` : 'Top Tier'}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            {insights.nextRankEstimate
              ? `Estimated to reach ${insights.nextRankEstimate.nextRankLabel}`
              : 'Based on observed community rank cutoffs'}
          </p>
        </div>
      </div>

      {/* MMR Graph + Auto Insights & Daily Quests */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-xl font-bold text-white">MMR Progression Graph</h3>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {pts.length} snapshot{pts.length === 1 ? '' : 's'}
            </span>
          </div>

          {pts.length < 2 ? (
            <p className="mt-6 text-xs text-slate-400">
              Daily & match-change MMR snapshots are being recorded. Check back after your next ranked game to see the curve grow.
            </p>
          ) : (
            <div className="mt-4">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="h-40 w-full overflow-visible"
                role="img"
                aria-label="MMR history line graph"
              >
                <line x1="12" y1={chartH - 16} x2={chartW - 12} y2={chartH - 16} stroke="rgba(255,255,255,0.08)" />
                <line x1="12" y1="16" x2={chartW - 12} y2="16" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <polyline
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={polylinePoints}
                />
                {pts.map((p, idx) => {
                  const x = (idx / (pts.length - 1)) * (chartW - 24) + 12;
                  const y = chartH - 16 - ((p.mmr - minMmr) / mmrSpan) * (chartH - 32);
                  return (
                    <circle key={`${p.date}-${idx}`} cx={x} cy={y} r="3.5" fill="#F59E0B">
                      <title>{`${p.date}: ${p.mmr} MMR`}</title>
                    </circle>
                  );
                })}
              </svg>
              <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                <span>{pts[0]?.date} ({formatNumber(pts[0]?.mmr ?? 0)} MMR)</span>
                <span>{pts[pts.length - 1]?.date} ({formatNumber(pts[pts.length - 1]?.mmr ?? 0)} MMR)</span>
              </div>
            </div>
          )}

          {/* Auto Plain-Language Insights & Badges */}
          {insights.autoInsights.length > 0 && (
            <div className="mt-5 border-t border-white/[0.06] pt-4 space-y-1.5">
              <p className="text-xs font-semibold text-slate-300">Auto Insights Report</p>
              {insights.autoInsights.map((line, i) => (
                <p key={i} className="text-xs text-slate-400">
                  · {line}
                </p>
              ))}
            </div>
          )}

          {insights.badges.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-white/[0.06] pt-3">
              {insights.badges.map((b) => (
                <div key={b.title} className="inline-flex items-center gap-1.5 text-xs">
                  <Award className="h-3.5 w-3.5 text-amber-400" />
                  <span className="font-semibold text-white">{b.title}</span>
                  <span className="text-slate-500">({b.detail})</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Daily Quests & Input Devices */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
            <h3 className="font-display text-xl font-bold text-white">Today&apos;s Daily Quests</h3>
            <div className="mt-3 space-y-3">
              {insights.dailyQuests.map((q) => {
                const pct = Math.min(100, Math.round((q.current / q.target) * 100));
                return (
                  <div key={q.id}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-200">{q.title}</span>
                      <span className="font-mono text-amber-400 tabular-nums">
                        {formatNumber(Math.min(q.current, q.target))} / {formatNumber(q.target)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div className="h-full bg-amber-500 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
            <h3 className="font-display text-xl font-bold text-white">Input Device Breakdown</h3>
            {insights.inputDevices.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No archived matches with device metadata yet.</p>
            ) : (
              <div className="mt-3 divide-y divide-white/[0.06]">
                {insights.inputDevices.map((d) => (
                  <div key={d.device} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      {renderDeviceIcon(d.device)}
                      <span className="font-medium text-white">{d.device}</span>
                    </div>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {d.games}g · {d.winRate}% WR · {formatDecimal(d.kd)} K/D
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Map Stats + Duo Synergy + Playtime & Sessions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xl font-bold text-white">Map Performance Breakdown</h3>
            {insights.bestMap && (
              <span className="text-xs text-emerald-400">
                Best: {insights.bestMap.mapName} ({insights.bestMap.winRate}% WR)
                {insights.worstMap && insights.worstMap.mapId !== insights.bestMap.mapId
                  ? ` · Needs work: ${insights.worstMap.mapName} (${insights.worstMap.winRate}%)`
                  : ''}
              </span>
            )}
          </div>

          {insights.mapStats.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">Sync matches to build per-map stats.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[440px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2 pr-2">Map</th>
                    <th className="px-2 py-2 text-right">Games</th>
                    <th className="px-2 py-2 text-right">Win Rate</th>
                    <th className="px-2 py-2 text-right">K/D</th>
                    <th className="py-2 pl-2 text-right">Avg DMG</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {insights.mapStats.map((m) => (
                    <tr key={m.mapId}>
                      <td className="py-2.5 pr-2 font-medium text-white">{m.mapName}</td>
                      <td className="px-2 py-2.5 text-right font-mono text-slate-300 tabular-nums">{m.games}</td>
                      <td
                        className={`px-2 py-2.5 text-right font-mono tabular-nums ${
                          m.winRate >= 55 ? 'text-emerald-400' : m.winRate < 45 ? 'text-red-400' : 'text-slate-200'
                        }`}
                      >
                        {m.winRate}%
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono text-white tabular-nums">
                        {formatDecimal(m.kd)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono text-slate-400 tabular-nums">
                        {formatNumber(m.avgDamage)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-6 lg:col-span-5">
          {/* Duo & Teammate Synergy */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
            <h3 className="font-display text-xl font-bold text-white">Duo & Teammate Synergy</h3>
            {insights.duoSynergy.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Play multiple archived matches with teammates or party members to unlock duo win rates.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-white/[0.06]">
                {insights.duoSynergy.map((d) => (
                  <div key={d.copsUserId} className="flex items-center justify-between py-2 text-xs">
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectPlayerId(d.copsUserId)}
                        className="font-medium text-white hover:text-amber-400 cursor-pointer"
                      >
                        {d.username}
                      </button>
                      <span className="ml-1.5 text-slate-500">
                        {d.games}g{d.partyGames > 0 ? ` (${d.partyGames} party)` : ''}
                      </span>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        d.winRate >= 55 ? 'text-emerald-400' : 'text-slate-300'
                      }`}
                    >
                      {d.winRate}% WR
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Session Summaries & Peak Playtime */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
            <h3 className="font-display text-xl font-bold text-white">Recent Sessions & Peak Times</h3>
            {insights.playtime.byDay.length > 0 && (
              <p className="mt-1 text-xs text-slate-400">
                Strongest day:{' '}
                <span className="font-semibold text-white">
                  {DAY_NAMES[
                    [...insights.playtime.byDay].sort(
                      (a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games
                    )[0].day
                  ]}
                </span>
                {insights.playtime.byHour.length > 0
                  ? ` · Peak UTC hour: ${String(
                      [...insights.playtime.byHour].sort((a, b) => b.games - a.games)[0].hour
                    ).padStart(2, '0')}:00`
                  : ''}
              </p>
            )}
            {insights.sessions.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No grouped play sessions archived yet.</p>
            ) : (
              <div className="mt-3 divide-y divide-white/[0.06]">
                {insights.sessions.slice(0, 4).map((s, idx) => (
                  <div key={idx} className="flex items-center justify-between py-2 text-xs">
                    <div>
                      <span className="font-medium text-white">
                        {s.games} games · {s.wins}W–{s.losses}L
                      </span>
                      <p className="text-[11px] text-slate-500">
                        Best map: {s.bestMap} · {formatRelativeTimestamp(s.endedAt)}
                      </p>
                    </div>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {s.kills}/{s.deaths} K/D
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

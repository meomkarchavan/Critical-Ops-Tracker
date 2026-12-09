import {
  ArrowLeft,
  Check,
  Clapperboard,
  Copy,
  ExternalLink,
  Film,
  Gamepad2,
  Keyboard,
  Share2,
  Smartphone,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import {
  formatDecimal,
  formatDurationSeconds,
  formatNumber,
  formatRelativeTimestamp,
  getFactionName,
  getGameModeName,
  getMapName,
} from '../lib/constants';
import {
  createVaultEntryApi,
  fetchFullMatchDetail,
  fetchVaultEntries,
  type FullMatchDetailResponse,
  type VaultEntryItem,
} from '../lib/hubApi';
import { PebbleCard } from './ui/PebbleCard';
import { StatusPill } from './ui/StatusPill';
import { ApiBanner } from './ApiBanner';

interface MatchDetailViewProps {
  onNotify: (msg: string) => void;
}

function renderInputIcon(flags: number) {
  const hasKbm = (flags & 1) !== 0;
  const hasTouch = (flags & 2) !== 0;
  const hasGamepad = (flags & 4) !== 0;
  const labels: string[] = [];
  if (hasTouch) labels.push('Touch');
  if (hasKbm) labels.push('Keyboard & Mouse');
  if (hasGamepad) labels.push('Gamepad');
  const title = labels.length > 0 ? labels.join(' + ') : 'Touch';

  if (hasKbm && !hasTouch && !hasGamepad) {
    return (
      <span title={title} className="inline-flex text-sky-400">
        <Keyboard className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (hasGamepad && !hasTouch && !hasKbm) {
    return (
      <span title={title} className="inline-flex text-amber-400">
        <Gamepad2 className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (labels.length > 1) {
    return (
      <span title={title} className="inline-flex items-center gap-0.5 text-sky-400">
        {hasTouch && <Smartphone className="h-3.5 w-3.5 text-emerald-400" />}
        {hasKbm && <Keyboard className="h-3.5 w-3.5 text-sky-400" />}
        {hasGamepad && <Gamepad2 className="h-3.5 w-3.5 text-amber-400" />}
      </span>
    );
  }
  return (
    <span title={title} className="inline-flex text-emerald-400">
      <Smartphone className="h-3.5 w-3.5" />
    </span>
  );
}

export function MatchDetailView({ onNotify }: MatchDetailViewProps) {
  const { matchId } = useParams<{ matchId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const viewerParam = searchParams.get('viewer');
  const viewerId = viewerParam && /^\d+$/.test(viewerParam) ? Number(viewerParam) : undefined;

  const { firebaseUser, getIdToken, signInWithGoogle } = useAuth();
  const [detail, setDetail] = useState<FullMatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Phase 3A: Attached Replay Vault entries & modal state
  const [vaultItems, setVaultItems] = useState<VaultEntryItem[]>([]);
  const [vaultModalMode, setVaultModalMode] = useState<'replay' | 'clip' | null>(null);
  const [vaultTitle, setVaultTitle] = useState('');
  const [vaultClipUrl, setVaultClipUrl] = useState('');
  const [vaultNote, setVaultNote] = useState('');
  const [vaultTags, setVaultTags] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultErr, setVaultErr] = useState<string | null>(null);

  useEffect(() => {
    if (!matchId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchFullMatchDetail(matchId, viewerId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setDetail(null);
          setError(err instanceof Error ? err.message : 'Unable to load match scoreboard.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    fetchVaultEntries({ matchId })
      .then((res) => {
        if (!cancelled) setVaultItems(res.entries);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [matchId, viewerId]);

  const openVaultModal = (mode: 'replay' | 'clip') => {
    setVaultModalMode(mode);
    setVaultErr(null);
    if (detail) {
      setVaultTitle(
        mode === 'replay'
          ? `${getMapName(detail.match.mapId)} ${detail.match.scoreTeam0}–${detail.match.scoreTeam1} Match Replay`
          : `${getMapName(detail.match.mapId)} Highlight Clip`
      );
    }
  };

  const handleVaultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultModalMode || !detail) return;
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    setVaultBusy(true);
    setVaultErr(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');
      const res = await createVaultEntryApi(token, {
        entryType: vaultModalMode,
        matchId: detail.match.id,
        replayId: detail.match.replayId ?? null,
        clipUrl: vaultModalMode === 'clip' ? vaultClipUrl.trim() : null,
        mapId: detail.match.mapId,
        title: vaultTitle,
        note: vaultNote,
        tags: vaultTags,
      });
      setVaultItems((prev) => [res.entry, ...prev]);
      setVaultModalMode(null);
      setVaultClipUrl('');
      setVaultNote('');
      setVaultTags('');
      onNotify(
        vaultModalMode === 'replay'
          ? 'Shared match to the Replay Vault.'
          : 'Attached clip to this match and the Replay Vault.'
      );
    } catch (err) {
      setVaultErr(err instanceof Error ? err.message : 'Unable to submit to Replay Vault.');
    } finally {
      setVaultBusy(false);
    }
  };

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(`Copied ${label}.`);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 pb-16">
        <div className="h-44 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
        <div className="h-72 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4 pb-16">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <ApiBanner
          title="Match Not Found"
          message={error ?? 'This match could not be found in the archive or Critical Ops API.'}
        />
      </div>
    );
  }

  const { match, players, vodLink } = detail;
  const team0Players = [...players]
    .filter((p) => p.team === 0)
    .sort((a, b) => (b.rating?.finalRating ?? 0) - (a.rating?.finalRating ?? 0) || b.kills - a.kills);
  const team1Players = [...players]
    .filter((p) => p.team === 1)
    .sort((a, b) => (b.rating?.finalRating ?? 0) - (a.rating?.finalRating ?? 0) || b.kills - a.kills);
  const mvpPlayer = [...players].sort(
    (a, b) => (b.rating?.finalRating ?? 0) - (a.rating?.finalRating ?? 0) || b.kills - a.kills
  )[0];

  const renderTeamTable = (
    teamIdx: 0 | 1,
    factionId: number,
    score: number,
    roster: typeof players
  ) => {
    const isWinner = match.winningTeam === teamIdx;
    const isCoalition = factionId === 0;
    return (
      <section className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#121720]">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <h2
              className={`font-display text-xl font-bold ${
                isCoalition ? 'text-sky-400' : 'text-amber-400'
              }`}
            >
              {getFactionName(factionId, teamIdx)}
            </h2>
            <span className="font-mono text-xs font-semibold text-slate-400">
              {isWinner ? 'VICTORY' : 'DEFEAT'}
            </span>
          </div>
          <span className="font-mono text-2xl font-bold text-white tabular-nums">{score}</span>
        </div>

        {/* Mobile Cards */}
        <div className="block sm:hidden divide-y divide-white/[0.06]">
          {roster.map((p) => {
            const isViewer = viewerId === p.copsUserId;
            return (
              <div
                key={p.copsUserId}
                className={`p-4 space-y-2.5 ${isViewer ? 'bg-amber-500/[0.06]' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Link
                      to={`/p/${p.copsUserId}`}
                      className="font-semibold text-sm text-white hover:text-amber-400 truncate"
                    >
                      {p.username}
                    </Link>
                    {p.leftMatch && (
                      <span className="font-mono text-[10px] text-amber-300 shrink-0">Left</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {renderInputIcon(p.inputDeviceFlags)}
                    <span className="font-mono text-xs font-semibold tabular-nums">
                      {p.rating ? (
                        <span
                          className={
                            p.rating.finalRating >= 1.15
                              ? 'text-emerald-400'
                              : p.rating.finalRating >= 0.9
                                ? 'text-amber-400'
                                : 'text-red-400'
                          }
                        >
                          {formatDecimal(p.rating.finalRating, 2)}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#0F141C] px-3 py-2 text-xs">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">
                      K / D / A
                    </div>
                    <div className="font-mono text-white tabular-nums">
                      {p.kills} / {p.deaths} / {p.assists}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">ADR</div>
                    <div className="font-mono text-slate-300 tabular-nums">
                      {p.rating ? Math.round(p.rating.adr) : '—'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Damage</div>
                    <div className="font-mono text-slate-300 tabular-nums">
                      {formatNumber(p.damageDealt)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-slate-400">
                <th className="py-2.5 pl-5 pr-3">Player</th>
                <th className="px-3 py-2.5 text-center">Input</th>
                <th className="px-3 py-2.5 text-right">C-Ops Rating</th>
                <th className="px-3 py-2.5 text-right">K / D / A</th>
                <th className="px-3 py-2.5 text-right">ADR</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Damage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {roster.map((p) => {
                const isViewer = viewerId === p.copsUserId;
                return (
                  <tr
                    key={p.copsUserId}
                    className={`transition-colors hover:bg-white/[0.03] ${
                      isViewer ? 'bg-amber-500/[0.06]' : ''
                    }`}
                  >
                    <td className="py-3 pl-5 pr-3">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/p/${p.copsUserId}`}
                          className="font-semibold text-white hover:text-amber-400"
                        >
                          {p.username}
                        </Link>
                        {p.leftMatch && (
                          <span className="font-mono text-[10px] text-amber-300">Left Match</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center">{renderInputIcon(p.inputDeviceFlags)}</td>
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                      {p.rating ? (
                        <span
                          className={
                            p.rating.finalRating >= 1.15
                              ? 'text-emerald-400'
                              : p.rating.finalRating >= 0.9
                                ? 'text-amber-400'
                                : 'text-red-400'
                          }
                        >
                          {formatDecimal(p.rating.finalRating, 2)}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-white tabular-nums">
                      {p.kills} / {p.deaths} / {p.assists}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-300 tabular-nums">
                      {p.rating ? Math.round(p.rating.adr) : '—'}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right font-mono text-slate-300 tabular-nums">
                      {formatNumber(p.damageDealt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {match.replayId && (
            <button
              type="button"
              onClick={() => copyText('replay', match.replayId!, 'Replay ID')}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#121720] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-400 cursor-pointer"
            >
              {copiedKey === 'replay' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy Replay ID
            </button>
          )}
          {vodLink && (
            <a
              href={vodLink.deepLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
            >
              <Video className="h-3.5 w-3.5" />
              Watch on VOD ({vodLink.offsetFormatted})
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {match.replayId && (
            <button
              type="button"
              onClick={() => openVaultModal('replay')}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#121720] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-400 cursor-pointer"
            >
              <Film className="h-3.5 w-3.5" />
              Share to Replay Vault
            </button>
          )}
          <button
            type="button"
            onClick={() => openVaultModal('clip')}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#121720] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-400 cursor-pointer"
          >
            <Clapperboard className="h-3.5 w-3.5" />
            Attach Clip
          </button>
          <button
            type="button"
            onClick={() => copyText('share', window.location.href, 'match link')}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
          >
            {copiedKey === 'share' ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
            Share Match
          </button>
        </div>
      </div>

      {/* Share to Replay Vault / Attach Clip Modal */}
      {vaultModalMode && (
        <form
          onSubmit={handleVaultSubmit}
          className="rounded-xl border border-amber-500/40 bg-[#121720] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              {vaultModalMode === 'replay' ? 'Share Match to Replay Vault' : 'Attach Highlight Clip'}
            </h2>
            <button
              type="button"
              onClick={() => setVaultModalMode(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {vaultErr && (
            <p className="rounded-md bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
              {vaultErr}
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Title *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={vaultTitle}
                onChange={(e) => setVaultTitle(e.target.value)}
                className="w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
            {vaultModalMode === 'clip' ? (
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  HTTPS Clip URL * (YouTube, Twitch, Kick, Medal.tv, Streamable)
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://youtu.be/..."
                  value={vaultClipUrl}
                  onChange={(e) => setVaultClipUrl(e.target.value)}
                  className="w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Pre-filled Replay ID</label>
                <input
                  type="text"
                  readOnly
                  value={match.replayId ?? ''}
                  className="w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs font-mono text-slate-400"
                />
              </div>
            )}
            <div>
              <label className="block text-xs text-slate-400 mb-1">Tags (comma-separated)</label>
              <input
                type="text"
                placeholder="clutch, ace, comeback"
                value={vaultTags}
                onChange={(e) => setVaultTags(e.target.value)}
                className="w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Note / Round Timestamp</label>
              <input
                type="text"
                placeholder="e.g. Round 12 1v3 clutch"
                value={vaultNote}
                onChange={(e) => setVaultNote(e.target.value)}
                className="w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setVaultModalMode(null)}
              className="px-3 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={vaultBusy}
              className="rounded-md bg-amber-500 px-4 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              {vaultBusy ? 'Publishing...' : 'Publish to Vault'}
            </button>
          </div>
        </form>
      )}

      {/* Match Scoreboard Banner */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium text-amber-400">
              {match.gameType === 1 ? 'Ranked Match' : 'Casual / Custom Match'} ·{' '}
              {getGameModeName(match.gameModeId)}
            </p>
            <h1 className="mt-1 font-display text-4xl font-bold tracking-tight text-white">
              {getMapName(match.mapId)}
            </h1>
            <p className="mt-1.5 text-xs text-slate-400 font-mono tabular-nums">
              {formatRelativeTimestamp(match.endedAt)} · Duration{' '}
              {formatDurationSeconds(match.startedAt, match.endedAt)}
              {match.lobbyAvgMmr && (
                <>
                  {' · '}Lobby Avg {formatNumber(match.lobbyAvgMmr)} MMR
                  {match.advantageLabel && ` (${match.advantageLabel})`}
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-5 font-mono">
            <div className="text-center">
              <p className="text-[11px] text-slate-400">
                {getFactionName(match.factionTeam0, 0)}
              </p>
              <p
                className={`text-4xl font-bold tabular-nums ${
                  match.winningTeam === 0 ? 'text-emerald-400' : 'text-slate-300'
                }`}
              >
                {match.scoreTeam0}
              </p>
            </div>
            <span className="text-2xl text-slate-600">–</span>
            <div className="text-center">
              <p className="text-[11px] text-slate-400">
                {getFactionName(match.factionTeam1, 1)}
              </p>
              <p
                className={`text-4xl font-bold tabular-nums ${
                  match.winningTeam === 1 ? 'text-emerald-400' : 'text-slate-300'
                }`}
              >
                {match.scoreTeam1}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Two Team Scoreboards */}
      <div className="space-y-6">
        {mvpPlayer && (
        <PebbleCard className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <StatusPill variant="win">Match MVP</StatusPill>
            <Link
              to={`/p/${mvpPlayer.copsUserId}`}
              className="font-display text-[18px] font-semibold text-ink hover:text-accent-text"
            >
              {mvpPlayer.username}
            </Link>
          </div>
          <div className="flex items-center gap-4 font-mono text-[13px] tabular-nums text-ink-2">
            <span>
              <strong className="text-ink">{mvpPlayer.kills}</strong>/{mvpPlayer.deaths}/{mvpPlayer.assists} K/D/A
            </span>
            {mvpPlayer.rating?.finalRating != null && (
              <span className="font-semibold text-accent-text">
                {mvpPlayer.rating.finalRating.toFixed(2)} Rating
              </span>
            )}
          </div>
        </PebbleCard>
      )}
      {renderTeamTable(0, match.factionTeam0, match.scoreTeam0, team0Players)}
        {renderTeamTable(1, match.factionTeam1, match.scoreTeam1, team1Players)}
      </div>

      {/* Attached Replay Vault Entries */}
      {vaultItems.length > 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              Attached Replay Vault Entries ({vaultItems.length})
            </h2>
            <Link to="/community/vault" className="text-xs font-medium text-amber-400 hover:underline">
              Open Replay Vault →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {vaultItems.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-white/[0.08] bg-[#0A0D12] p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">{item.title}</span>
                  <span className="text-[11px] uppercase text-amber-400">{item.entryType}</span>
                </div>
                {item.note && <p className="text-xs text-slate-400">{item.note}</p>}
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                  <span>By {item.submitterIgn}</span>
                  {item.clipUrl ? (
                    <a
                      href={item.clipUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-amber-400 hover:underline"
                    >
                      Watch Clip <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

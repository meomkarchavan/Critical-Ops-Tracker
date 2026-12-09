import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Database,
  Film,
  History,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Star,
  Swords,
  Tv,
  Users,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { formatNumber } from '../lib/constants';
import {
  fetchAdminAuditLogs,
  fetchAdminDisputedMatches,
  fetchAdminOpsOverview,
  fetchAdminStreamers,
  fetchAdminVaultEntries,
  fetchSeasonRecapsList,
  generateSeasonRecapAdmin,
  moderateStreamerAdmin,
  moderateVaultEntryAdmin,
  resolveAdminDisputedMatch,
  resolveDisputeAdmin,
  triggerAdminBackfillRatings,
  triggerClanBackfillAdmin,
  type AdminAuditLogItem,
  type AdminDisputedMatchItem,
  type AdminOpsOverview,
  type AdminStreamerRow,
  type SeasonRecapListItem,
  type VaultEntryItem,
} from '../lib/hubApi';

interface AdminOpsViewProps {
  onNotify: (msg: string) => void;
}

export function AdminOpsView({ onNotify }: AdminOpsViewProps) {
  const { firebaseUser, account, getIdToken, signInWithGoogle } = useAuth();
  const [data, setData] = useState<AdminOpsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busyDisputeId, setBusyDisputeId] = useState<number | null>(null);
  const [streamers, setStreamers] = useState<AdminStreamerRow[]>([]);
  const [busyStreamerId, setBusyStreamerId] = useState<number | null>(null);
  const [backfillBusy, setBackfillBusy] = useState(false);

  // Phase 3A & 3B Admin state: Unified Mod Queue, Disputed Matches, Audit Log, Clan backfill & Season Recap generator
  const [modTab, setModTab] = useState<'disputes' | 'streamers' | 'vault' | 'tournaments'>('disputes');
  const [vaultQueue, setVaultQueue] = useState<VaultEntryItem[]>([]);
  const [busyVaultId, setBusyVaultId] = useState<number | null>(null);
  const [disputedMatches, setDisputedMatches] = useState<AdminDisputedMatchItem[]>([]);
  const [busyMatchId, setBusyMatchId] = useState<number | null>(null);
  const [matchNotes, setMatchNotes] = useState<Record<number, string>>({});
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [clanBackfillBusy, setClanBackfillBusy] = useState(false);
  const [seasonList, setSeasonList] = useState<SeasonRecapListItem[]>([]);
  const [seasonNumberInput, setSeasonNumberInput] = useState<number>(1);
  const [seasonTitleInput, setSeasonTitleInput] = useState('');
  const [seasonGenBusy, setSeasonGenBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [res, streamerRes, vaultRes, seasonsRes, disputedRes, auditRes] = await Promise.all([
        fetchAdminOpsOverview(token),
        fetchAdminStreamers(token),
        fetchAdminVaultEntries(token).catch(() => ({ entries: [] })),
        fetchSeasonRecapsList().catch(() => ({ seasons: [] })),
        fetchAdminDisputedMatches(token).catch(() => ({ matches: [] })),
        fetchAdminAuditLogs(token, 40).catch(() => ({ logs: [] })),
      ]);
      setData(res);
      setStreamers(streamerRes.streamers);
      setVaultQueue(vaultRes.entries);
      setSeasonList(seasonsRes.seasons);
      setDisputedMatches(disputedRes.matches);
      setAuditLogs(auditRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin operations data.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    if (firebaseUser && account?.isAdmin) {
      loadOverview();
    }
  }, [firebaseUser, account?.isAdmin, loadOverview]);

  const handleModerateStreamer = async (
    streamerId: number,
    payload: { isApproved?: boolean; isFeatured?: boolean; resetReports?: boolean }
  ) => {
    const token = await getIdToken();
    if (!token) return;
    setBusyStreamerId(streamerId);
    try {
      await moderateStreamerAdmin(token, streamerId, payload);
      onNotify('Streamer status updated.');
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update streamer.');
    } finally {
      setBusyStreamerId(null);
    }
  };

  const handleRunBackfill = async () => {
    const token = await getIdToken();
    if (!token) return;
    setBackfillBusy(true);
    try {
      const res = await triggerAdminBackfillRatings(token);
      onNotify(
        `Backfill complete · ${res.matchesProcessed} matches, ${res.ratingsSaved} ratings, ${res.playersRefreshed} player summaries.`
      );
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backfill failed.');
    } finally {
      setBackfillBusy(false);
    }
  };

  const handleRunClanBackfill = async () => {
    const token = await getIdToken();
    if (!token) return;
    setClanBackfillBusy(true);
    try {
      const res = await triggerClanBackfillAdmin(token);
      onNotify(`Clan backfill complete · ${res.clansIndexed} clans, ${res.membersIndexed} members indexed.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Clan backfill failed.');
    } finally {
      setClanBackfillBusy(false);
    }
  };

  const handleModerateVault = async (
    entryId: number,
    payload: { isHidden?: boolean; resetReports?: boolean }
  ) => {
    const token = await getIdToken();
    if (!token) return;
    setBusyVaultId(entryId);
    try {
      await moderateVaultEntryAdmin(token, entryId, payload);
      onNotify('Replay Vault entry updated.');
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update vault entry.');
    } finally {
      setBusyVaultId(null);
    }
  };

  const handleGenerateSeasonRecap = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) return;
    setSeasonGenBusy(true);
    try {
      const res = await generateSeasonRecapAdmin(
        token,
        seasonNumberInput,
        seasonTitleInput.trim() || undefined
      );
      onNotify(`Season ${res.recap.seasonNumber} recap generated & frozen.`);
      setSeasonTitleInput('');
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to generate season recap.');
    } finally {
      setSeasonGenBusy(false);
    }
  };

  const handleResolveDispute = async (
    disputeId: number,
    decision: 'approved' | 'rejected'
  ) => {
    const token = await getIdToken();
    if (!token) return;
    setBusyDisputeId(disputeId);
    try {
      await resolveDisputeAdmin(token, disputeId, {
        decision,
        adminNote: notes[disputeId] ?? '',
      });
      onNotify(
        decision === 'approved'
          ? 'Dispute approved and IGN ownership transferred.'
          : 'Dispute rejected.'
      );
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to resolve dispute.');
    } finally {
      setBusyDisputeId(null);
    }
  };

  const handleResolveTournamentMatch = async (
    tm: AdminDisputedMatchItem,
    payload:
      | { action: 'reset' }
      | { action: 'override'; winnerTeamId: number; scoreA: number; scoreB: number }
  ) => {
    const token = await getIdToken();
    if (!token) return;
    setBusyMatchId(tm.id);
    try {
      const note = (matchNotes[tm.id] ?? '').trim();
      if (payload.action === 'reset') {
        await resolveAdminDisputedMatch(token, tm.id, { action: 'reset', note });
        onNotify(`Reset tournament match #${tm.id} back to pending.`);
      } else {
        await resolveAdminDisputedMatch(token, tm.id, {
          action: 'override',
          slug: tm.tournamentSlug,
          winnerTeamId: payload.winnerTeamId,
          scoreA: payload.scoreA,
          scoreB: payload.scoreB,
          note,
        });
        onNotify(`Overrode winner for match #${tm.id} and advanced bracket.`);
      }
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to resolve disputed match.');
    } finally {
      setBusyMatchId(null);
    }
  };

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-white/[0.08] bg-[#121720] p-8 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-400" />
        <h1 className="mt-3 font-display text-2xl font-bold text-white">
          Admin Operations Console
        </h1>
        <p className="mt-2 text-xs text-slate-400">
          Sign in with an administrator Google account to access sync queue health, DAU analytics, and ownership disputes.
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          className="mt-4 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  if (!account?.isAdmin) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-red-500/25 bg-[#121720] p-8 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-red-400" />
        <h1 className="mt-3 font-display text-2xl font-bold text-white">Access Restricted</h1>
        <p className="mt-2 text-xs text-slate-400">
          This dashboard is restricted to platform administrators.
        </p>
      </div>
    );
  }

  const maxDau = Math.max(1, ...(data?.dauSeries.map((d) => d.total) ?? [1]));
  const openDisputes = (data?.disputes ?? []).filter((d) => d.status === 'open');
  const resolvedDisputes = (data?.disputes ?? []).filter((d) => d.status !== 'open');

  return (
    <div className="space-y-8 pb-16">
      {/* Header */}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-white">
            Operations &amp; Sync Queue Console
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Centralized Critical Ops API rate-limit queue, failed sync logs, 14-day DAU, IGN dispute resolution, and verified OpenAPI schema audit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={backfillBusy}
            onClick={handleRunBackfill}
            className="inline-flex items-center gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
          >
            <Database className="h-3.5 w-3.5" />
            {backfillBusy ? 'Backfilling...' : 'Run Ratings Backfill'}
          </button>
          <button
            type="button"
            disabled={clanBackfillBusy}
            onClick={handleRunClanBackfill}
            className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#121720] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-amber-500/40 disabled:opacity-50 cursor-pointer"
          >
            <Shield className="h-3.5 w-3.5 text-amber-400" />
            {clanBackfillBusy ? 'Indexing Clans...' : 'Backfill Clan Index'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={loadOverview}
            className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#121720] px-4 py-2 text-xs font-semibold text-white hover:border-amber-500/40 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Telemetry
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
          {error}
        </div>
      )}

      {data && (
        <>
          {/* KPI Strip */}
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-6">
            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-[11px] font-medium text-slate-400">Queue Lag (Avg / Peak)</p>
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                {data.queue.avgQueueLagMs}ms
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                Peak {data.queue.maxQueueLagMs}ms · Depth {data.queue.queueDepth}
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-[11px] font-medium text-slate-400">API Quota Remaining</p>
              <p className="mt-2 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                {data.queue.rateLimit.remaining}/{data.queue.rateLimit.limit}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                429 Hits: {data.queue.rateLimitedCount}
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-[11px] font-medium text-slate-400">Deduped Calls Saved</p>
              <p className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {formatNumber(data.queue.dedupedHits)}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                Of {formatNumber(data.queue.totalRequests)} total calls
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-[11px] font-medium text-slate-400">Failed Syncs (24h)</p>
              <p
                className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                  data.summary.failedSyncs24h > 0 ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {formatNumber(data.summary.failedSyncs24h)}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                Session errors: {data.queue.failedRequests}
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-[11px] font-medium text-slate-400">DAU Today</p>
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                {formatNumber(data.summary.dauToday)}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                {formatNumber(data.summary.authenticatedDauToday)} signed-in
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-[11px] font-medium text-slate-400">Verified IGNs</p>
              <p className="mt-2 font-mono text-2xl font-bold text-sky-400 tabular-nums">
                {data.summary.verifiedPlayersCount}/{data.summary.totalTrackedPlayers}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                Open disputes: {data.summary.openDisputesCount}
              </p>
            </div>
          </section>

          {/* Unified 4-Tab Moderation Queue */}
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-5">
            <div className="flex flex-col justify-between gap-3 border-b border-white/[0.08] pb-4 lg:flex-row lg:items-center">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-amber-400" />
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    Unified Moderation Queue
                  </h2>
                  <p className="text-xs text-slate-400">
                    Every approval, transfer, hide, and match override is recorded in the Admin Audit Log below.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  {
                    id: 'disputes' as const,
                    label: 'IGN Disputes',
                    count: openDisputes.length,
                    icon: ShieldCheck,
                  },
                  {
                    id: 'streamers' as const,
                    label: 'Streamers',
                    count: streamers.filter((s) => !s.isApproved || s.reportCount > 0).length,
                    icon: Tv,
                  },
                  {
                    id: 'vault' as const,
                    label: 'Vault Clips',
                    count: vaultQueue.filter((v) => v.reportCount > 0).length,
                    icon: Film,
                  },
                  {
                    id: 'tournaments' as const,
                    label: 'Disputed Matches',
                    count: disputedMatches.length,
                    icon: Swords,
                  },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = modTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setModTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-[#0A0D12]'
                          : 'border border-white/10 bg-[#0A0D12] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                          active
                            ? 'bg-black/20 text-[#0A0D12]'
                            : tab.count > 0
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-white/[0.06] text-slate-400'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tab 1: IGN Ownership Disputes */}
            {modTab === 'disputes' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{openDisputes.length} open disputes</span>
                  <span className="font-mono tabular-nums">
                    {data.summary.pendingClaimsCount} active IGN verification challenges
                  </span>
                </div>

                {openDisputes.length === 0 ? (
                  <p className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-xs text-slate-400">
                    No open ownership disputes right now. When a user disputes a claimed IGN, it appears here for review and transfer.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {openDisputes.map((d) => (
                      <div
                        key={d.id}
                        className="rounded-lg border border-amber-500/25 bg-[#0A0D12] p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-white">
                              {d.username}{' '}
                              <span className="font-mono text-xs text-slate-400">
                                (ID #{d.copsUserId})
                              </span>
                            </p>
                            <p className="text-xs text-slate-400">
                              Claimant: <span className="text-slate-200">{d.claimantEmail}</span> · Reason: {d.reason}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-amber-400">OPEN #{d.id}</span>
                        </div>

                        <p className="rounded border border-white/[0.06] bg-[#121720] p-2.5 text-xs text-slate-300">
                          Proof note: {d.proofNote}
                        </p>

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <input
                            type="text"
                            value={notes[d.id] ?? ''}
                            onChange={(e) =>
                              setNotes((prev) => ({ ...prev, [d.id]: e.target.value }))
                            }
                            placeholder="Optional admin resolution note..."
                            className="h-8 flex-1 rounded-md border border-white/10 bg-[#121720] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyDisputeId === d.id}
                              onClick={() => handleResolveDispute(d.id, 'approved')}
                              className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-500 px-3 text-xs font-semibold text-[#0A0D12] hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve &amp; Transfer
                            </button>
                            <button
                              type="button"
                              disabled={busyDisputeId === d.id}
                              onClick={() => handleResolveDispute(d.id, 'rejected')}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-red-500/35 bg-red-500/10 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {resolvedDisputes.length > 0 && (
                  <div className="border-t border-white/[0.06] pt-3">
                    <p className="mb-2 text-[11px] font-semibold text-slate-400">
                      Recent Resolved Disputes
                    </p>
                    <div className="space-y-1.5 text-xs">
                      {resolvedDisputes.slice(0, 5).map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-2 text-slate-400"
                        >
                          <span>
                            #{d.id} · <strong className="text-slate-200">{d.username}</strong> ({d.claimantEmail})
                          </span>
                          <span
                            className={`font-mono text-[11px] uppercase ${
                              d.status === 'approved' ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {d.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Streamer Approvals & Reports */}
            {modTab === 'streamers' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{streamers.filter((s) => s.isApproved).length} approved / {streamers.length} total creators</span>
                  <span>{streamers.filter((s) => s.reportCount > 0).length} with reports</span>
                </div>

                {streamers.length === 0 ? (
                  <p className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-xs text-slate-400">
                    No Streamer Mode applications yet. Verified players can apply from Streamer Studio.
                  </p>
                ) : (
                  <>
                    <div className="md:hidden space-y-2">
                      {streamers.map((s) => (
                        <div key={s.userUid} className="rounded-row bg-inset p-3 space-y-1.5 text-[12px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-ink">{s.displayName || `User ${s.userUid}`}</span>
                            <span className="font-mono text-[11px] text-ink-2">{s.isVerifiedIgn ? 'Verified' : 'Pending'}</span>
                          </div>
                          <p className="text-[11px] text-ink-2">
                            Reports: {s.reportCount ?? 0}
                          </p>
                        </div>
                      ))}
                    </div>
                    <div className="hidden md:block overflow-x-auto">
                    <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-slate-400">
                          <th className="py-2 pr-3">Creator</th>
                          <th className="px-3 py-2">Verified IGN</th>
                          <th className="px-3 py-2">Channels</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2 text-right">Reports</th>
                          <th className="py-2 pl-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {streamers.map((s) => {
                          const channels = [
                            s.twitchLogin ? `Twitch:${s.twitchLogin}` : null,
                            s.youtubeHandle || s.youtubeChannelId
                              ? `YT:${s.youtubeHandle || s.youtubeChannelId}`
                              : null,
                            s.kickSlug ? `Kick:${s.kickSlug}` : null,
                            s.customStreamUrl ? 'Custom' : null,
                          ].filter(Boolean);
                          return (
                            <tr key={s.id} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 pr-3">
                                <p className="font-semibold text-white">{s.displayName}</p>
                                {s.isLive && (
                                  <span className="font-mono text-[10px] text-emerald-400">
                                    LIVE ({s.livePlatform}) · {formatNumber(s.viewerCount)}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-slate-300">
                                {s.username}{' '}
                                <span className="text-slate-500">#{s.copsUserId}</span>
                                {s.isVerifiedIgn ? (
                                  <span className="ml-1.5 text-emerald-400">✓</span>
                                ) : (
                                  <span className="ml-1.5 text-red-400">Unverified</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">
                                {channels.join(' · ') || '—'}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-[11px]">
                                <span
                                  className={
                                    s.isApproved ? 'text-emerald-400' : 'text-amber-400'
                                  }
                                >
                                  {s.isApproved ? 'APPROVED' : 'PENDING'}
                                </span>
                                {s.isFeatured && (
                                  <span className="ml-2 inline-flex items-center gap-0.5 text-amber-400">
                                    <Star className="h-3 w-3" />
                                    FEATURED
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                <span className={s.reportCount > 0 ? 'text-red-400 font-bold' : 'text-slate-500'}>
                                  {s.reportCount}
                                </span>
                              </td>
                              <td className="py-2.5 pl-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyStreamerId === s.id}
                                    onClick={() =>
                                      handleModerateStreamer(s.id, { isApproved: !s.isApproved })
                                    }
                                    className={`rounded px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                      s.isApproved
                                        ? 'border border-red-500/35 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                                        : 'bg-emerald-500 text-[#0A0D12] hover:bg-emerald-400'
                                    }`}
                                  >
                                    {s.isApproved ? 'Revoke' : 'Approve'}
                                  </button>
                                  {s.isApproved && (
                                    <button
                                      type="button"
                                      disabled={busyStreamerId === s.id}
                                      onClick={() =>
                                        handleModerateStreamer(s.id, { isFeatured: !s.isFeatured })
                                      }
                                      className={`rounded border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                        s.isFeatured
                                          ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                                          : 'border-white/15 text-slate-300 hover:text-white'
                                      }`}
                                    >
                                      {s.isFeatured ? 'Unfeature' : 'Feature'}
                                    </button>
                                  )}
                                  {s.reportCount > 0 && (
                                    <button
                                      type="button"
                                      disabled={busyStreamerId === s.id}
                                      onClick={() =>
                                        handleModerateStreamer(s.id, { resetReports: true })
                                      }
                                      className="rounded border border-white/15 px-2 py-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                                    >
                                      Clear Reports
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}
              </div>
            )}

            {/* Tab 3: Reported Vault Clips & Replays */}
            {modTab === 'vault' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{vaultQueue.filter((v) => v.reportCount > 0).length} flagged entries</span>
                  <span>{vaultQueue.length} total Vault clips &amp; replays</span>
                </div>

                {vaultQueue.length === 0 ? (
                  <p className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-xs text-slate-400">
                    No Replay Vault submissions yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {vaultQueue.slice(0, 25).map((v) => (
                      <div
                        key={v.id}
                        className={`rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                          v.isHidden
                            ? 'border-red-500/30 bg-red-500/5'
                            : v.reportCount > 0
                              ? 'border-amber-500/35 bg-[#0A0D12]'
                              : 'border-white/[0.06] bg-[#0A0D12]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-white truncate">
                            {v.title}{' '}
                            <span className="font-mono text-[10px] uppercase text-slate-400">
                              ({v.entryType})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-400">
                            By {v.submitterIgn} · {v.upvoteCount} upvotes ·{' '}
                            <span className={v.reportCount > 0 ? 'text-red-400 font-semibold' : ''}>
                              {v.reportCount} reports
                            </span>
                            {v.isHidden ? ' · HIDDEN' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyVaultId === v.id}
                            onClick={() => handleModerateVault(v.id, { isHidden: !v.isHidden })}
                            className={`rounded px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                              v.isHidden
                                ? 'bg-emerald-500 text-[#0A0D12]'
                                : 'border border-red-500/35 bg-red-500/10 text-red-300'
                            }`}
                          >
                            {v.isHidden ? 'Restore' : 'Hide'}
                          </button>
                          {v.reportCount > 0 && (
                            <button
                              type="button"
                              disabled={busyVaultId === v.id}
                              onClick={() => handleModerateVault(v.id, { resetReports: true })}
                              className="rounded border border-white/15 px-2 py-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                            >
                              Reset Flags
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Disputed Tournament Matches */}
            {modTab === 'tournaments' && (
              <div className="space-y-3">
                {disputedMatches.length === 0 ? (
                  <p className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-xs text-slate-400">
                    No disputed or stuck tournament matches right now.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {disputedMatches.map((tm) => (
                      <div
                        key={tm.id}
                        className="rounded-lg border border-amber-500/25 bg-[#0A0D12] p-4 space-y-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <Link
                              to={`/tournaments/${tm.tournamentSlug}`}
                              className="font-semibold text-amber-400 hover:underline"
                            >
                              {tm.tournamentTitle}
                            </Link>
                            <p className="mt-0.5 text-white font-semibold">
                              Round {tm.roundNumber} · Match #{tm.matchIndex + 1}:{' '}
                              {tm.teamA ? `[${tm.teamA.tag}] ${tm.teamA.name}` : 'TBD'} vs{' '}
                              {tm.teamB ? `[${tm.teamB.tag}] ${tm.teamB.name}` : 'TBD'}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] uppercase text-amber-300">
                            {tm.status}
                          </span>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <input
                            type="text"
                            value={matchNotes[tm.id] ?? ''}
                            onChange={(e) =>
                              setMatchNotes((prev) => ({ ...prev, [tm.id]: e.target.value }))
                            }
                            placeholder="Audit note (e.g., manual screenshot verified)..."
                            className="h-8 flex-1 rounded-md border border-white/10 bg-[#121720] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            {tm.teamA && (
                              <button
                                type="button"
                                disabled={busyMatchId === tm.id}
                                onClick={() =>
                                  handleResolveTournamentMatch(tm, {
                                    action: 'override',
                                    winnerTeamId: tm.teamA!.id,
                                    scoreA: 1,
                                    scoreB: 0,
                                  })
                                }
                                className="rounded-md bg-emerald-500 px-2.5 py-1.5 text-[11px] font-semibold text-[#0A0D12] hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                              >
                                Award {tm.teamA.tag}
                              </button>
                            )}
                            {tm.teamB && (
                              <button
                                type="button"
                                disabled={busyMatchId === tm.id}
                                onClick={() =>
                                  handleResolveTournamentMatch(tm, {
                                    action: 'override',
                                    winnerTeamId: tm.teamB!.id,
                                    scoreA: 0,
                                    scoreB: 1,
                                  })
                                }
                                className="rounded-md bg-emerald-500 px-2.5 py-1.5 text-[11px] font-semibold text-[#0A0D12] hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                              >
                                Award {tm.teamB.tag}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyMatchId === tm.id}
                              onClick={() =>
                                handleResolveTournamentMatch(tm, { action: 'reset' })
                              }
                              className="rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-amber-500/40 disabled:opacity-50 cursor-pointer"
                            >
                              Reset Pending
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 14-Day DAU + Season Finale Recap Generator */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* 14-Day DAU Chart */}
            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-amber-400" />
                  <h2 className="font-display text-xl font-bold text-white">
                    14-Day Daily Active Users
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-slate-400">Total / Signed-In</span>
              </div>

              <div className="mt-6 flex h-44 items-end gap-1.5">
                {data.dauSeries.map((day) => {
                  const totalPct = Math.max(4, Math.round((day.total / maxDau) * 100));
                  const authPct =
                    day.total > 0 ? Math.round((day.authenticated / day.total) * 100) : 0;
                  return (
                    <div
                      key={day.date}
                      className="flex flex-1 flex-col items-center gap-1.5"
                      title={`${day.date}: ${day.total} total (${day.authenticated} signed-in)`}
                    >
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {day.total}
                      </span>
                      <div className="flex h-28 w-full items-end overflow-hidden rounded-t bg-white/[0.04]">
                        <div
                          className="relative w-full rounded-t bg-slate-600/80 transition-all"
                          style={{ height: `${totalPct}%` }}
                        >
                          {authPct > 0 && (
                            <div
                              className="absolute bottom-0 left-0 right-0 bg-amber-500"
                              style={{ height: `${authPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-[9px] text-slate-500">
                        {day.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center gap-4 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                  Signed-in users
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-slate-600" />
                  Anonymous visitors
                </span>
              </div>
            </div>

            {/* Season Finale Recap Generator */}
            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-5 space-y-4">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-amber-400" />
                <h2 className="font-display text-xl font-bold text-white">
                  Season Finale Recap Generator
                </h2>
              </div>
              <p className="text-xs text-slate-400">
                Freeze Top 10 MMR, Highest Avg C-Ops Rating, Most Wins, Top Clans, and Season Map/Weapon Meta into a permanent archive page.
              </p>

              <form onSubmit={handleGenerateSeasonRecap} className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Season #</label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      required
                      value={seasonNumberInput}
                      onChange={(e) => setSeasonNumberInput(Number(e.target.value))}
                      className="w-full rounded-md border border-white/10 bg-[#0A0D12] px-2.5 py-2 text-xs text-white font-mono tabular-nums"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] text-slate-400 mb-1">Custom Title (optional)</label>
                    <input
                      type="text"
                      maxLength={90}
                      placeholder="Season 12 Finale Recap"
                      value={seasonTitleInput}
                      onChange={(e) => setSeasonTitleInput(e.target.value)}
                      className="w-full rounded-md border border-white/10 bg-[#0A0D12] px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={seasonGenBusy}
                  className="w-full rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  {seasonGenBusy ? 'Generating Snapshot...' : 'Generate & Freeze Season Recap'}
                </button>
              </form>

              {seasonList.length > 0 && (
                <div className="border-t border-white/[0.06] pt-3 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-400">Published Recaps</p>
                  {seasonList.map((s) => (
                    <div key={s.seasonNumber} className="flex items-center justify-between text-xs">
                      <Link
                        to={`/seasons/${s.seasonNumber}`}
                        className="text-amber-400 hover:underline font-medium"
                      >
                        Season {s.seasonNumber} — {s.title}
                      </Link>
                      <span className="font-mono text-[10px] text-slate-500">
                        {new Date(s.generatedAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Phase 3B: Admin Audit Log */}
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-amber-400" />
                <h2 className="font-display text-xl font-bold text-white">
                  Admin Moderation Audit Log
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                Latest {auditLogs.length} actions
              </span>
            </div>

            {auditLogs.length === 0 ? (
              <p className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-xs text-slate-400">
                No moderation actions recorded yet. Approvals, IGN transfers, Vault moderations, and match overrides will be logged here automatically.
              </p>
            ) : (
              <>
                <div className="md:hidden space-y-2">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="rounded-row bg-inset p-3 space-y-1 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink">{log.action}</span>
                        <span className="font-mono text-[11px] text-ink-2">Admin</span>
                      </div>
                      <p className="text-[11px] text-ink-2 truncate">
                        {log.targetId ?? '—'} {log.note ? `· ${log.note}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-slate-400">
                      <th className="py-2 pr-3">Time</th>
                      <th className="px-3 py-2">Admin</th>
                      <th className="px-3 py-2">Action</th>
                      <th className="px-3 py-2">Target</th>
                      <th className="py-2 pl-3">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-white/[0.02]">
                        <td className="py-2 pr-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-slate-200">{log.adminLabel}</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-amber-400">
                          {log.action}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-300">
                          {log.targetType}:{log.targetId}
                        </td>
                        <td className="py-2 pl-3 text-slate-400">{log.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>

          {/* Recent Sync & API Queue Logs */}
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-amber-400" />
                <h2 className="font-display text-xl font-bold text-white">
                  Recent Sync Queue &amp; Failure Logs
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-400">
                Latest {data.recentLogs.length} recorded events
              </span>
            </div>

            <div className="md:hidden space-y-2">
              {data.recentLogs.map((log, idx) => (
                <div key={idx} className="rounded-row bg-inset p-3 space-y-1 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-ink truncate">{log.endpoint}</span>
                    <span className="font-mono text-[11px] text-ink-2">{log.httpStatus}</span>
                  </div>
                  <p className="text-[11px] text-ink-2 truncate">
                    {log.status} · Queue {log.queueWaitMs}ms · Total {log.durationMs}ms
                  </p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2 pr-3">Time</th>
                    <th className="px-3 py-2">Endpoint</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">HTTP</th>
                    <th className="px-3 py-2 text-right">Queue Wait</th>
                    <th className="px-3 py-2 text-right">Upstream</th>
                    <th className="px-3 py-2 text-right">Quota Left</th>
                    <th className="py-2 pl-3">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                  {data.recentLogs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center font-sans text-slate-500">
                        No background syncs or failed API calls logged yet.
                      </td>
                    </tr>
                  ) : (
                    data.recentLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-white/[0.02]">
                        <td className="py-2 pr-3 text-slate-400">
                          {new Date(log.createdAt).toLocaleTimeString()}
                        </td>
                        <td className="px-3 py-2 text-slate-200">{log.endpoint}</td>
                        <td className="px-3 py-2">
                          <span
                            className={
                              log.status === 'ok'
                                ? 'text-emerald-400'
                                : log.status === 'rate_limited'
                                  ? 'text-amber-400'
                                  : 'text-red-400'
                            }
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {log.httpStatus ?? '—'}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300">{log.queueWaitMs}ms</td>
                        <td className="px-3 py-2 text-right text-slate-300">{log.durationMs}ms</td>
                        <td className="px-3 py-2 text-right text-amber-400">
                          {log.rateRemaining ?? '—'}
                        </td>
                        <td className="py-2 pl-3 font-sans text-slate-400">
                          {log.errorMessage || (log.copsUserId ? `Player #${log.copsUserId}` : '—')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Verified OpenAPI v2 Schema Audit Pass */}
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-sky-400" />
                <h2 className="font-display text-xl font-bold text-white">
                  OpenAPI v2 Schema Verification Pass
                </h2>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                Verified {data.schemaAudit.verifiedAt} · {data.schemaAudit.specUrl}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {data.schemaAudit.schemas.map((schema) => (
                <div
                  key={schema.name}
                  className="rounded-lg border border-white/[0.08] bg-[#0A0D12] p-4 space-y-3"
                >
                  <div>
                    <p className="font-mono text-sm font-bold text-white">{schema.name}</p>
                    <p className="text-[11px] text-slate-400">{schema.endpoint}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-emerald-400">Confirmed Fields</p>
                    <p className="mt-1 font-mono text-[11px] leading-relaxed text-slate-300">
                      {schema.confirmedFields.join(', ')}
                    </p>
                  </div>
                  <div className="border-t border-white/[0.06] pt-2">
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-amber-400">
                      <AlertTriangle className="h-3 w-3" />
                      Not Returned by API
                    </p>
                    <p className="mt-1 font-mono text-[11px] leading-relaxed text-slate-400">
                      {schema.missingFields.join(', ')}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data.schemaAudit.fallbackInputs.map((item) => (
                <div
                  key={item.feature}
                  className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 space-y-1.5"
                >
                  <p className="text-xs font-semibold text-white">{item.feature}</p>
                  <p className="text-xs text-slate-400">
                    <span className="text-emerald-400">Direct inputs:</span> {item.availableDirectly}
                  </p>
                  <p className="text-xs text-slate-300">
                    <span className="text-amber-400">Fallback design:</span> {item.requiredFallback}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Star,
  Tv,
  Users,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { formatNumber } from '../lib/constants';
import {
  fetchAdminOpsOverview,
  fetchAdminStreamers,
  moderateStreamerAdmin,
  resolveDisputeAdmin,
  triggerAdminBackfillRatings,
  type AdminOpsOverview,
  type AdminStreamerRow,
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

  const loadOverview = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [res, streamerRes] = await Promise.all([
        fetchAdminOpsOverview(token),
        fetchAdminStreamers(token),
      ]);
      setData(res);
      setStreamers(streamerRes.streamers);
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

          {/* 14-Day DAU + Dispute Queue */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* 14-Day DAU Chart */}
            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-5">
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

            {/* Ownership Dispute Queue */}
            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-400" />
                  <h2 className="font-display text-xl font-bold text-white">
                    IGN Ownership Dispute Queue
                  </h2>
                </div>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {openDisputes.length} open · {data.summary.pendingClaimsCount} active challenges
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
          </section>

          {/* Streamer Showcase Moderation */}
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Tv className="h-4 w-4 text-amber-400" />
                <h2 className="font-display text-xl font-bold text-white">
                  Streamer Showcase Moderation
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {streamers.filter((s) => s.isApproved).length} approved / {streamers.length} total
              </span>
            </div>

            {streamers.length === 0 ? (
              <p className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-xs text-slate-400">
                No Streamer Mode applications yet. Verified players can apply from Streamer Studio.
              </p>
            ) : (
              <div className="overflow-x-auto">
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

            <div className="overflow-x-auto">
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

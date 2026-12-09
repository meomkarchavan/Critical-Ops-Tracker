import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
 AlertTriangle,
 ArrowLeft,
 CheckCircle2,
 Coins,
 Crown,
 Play,
 ShieldCheck,
 Users,
 X,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import {
 advanceTournamentStageApi,
 fetchTournamentDetail,
 registerTournamentTeamApi,
 submitTournamentPickemApi,
 verifyTournamentMatchApi,
 type TournamentDetailData,
} from '../lib/hubApi';
import { formatNumber } from '../lib/constants';

export const TournamentDetailView: React.FC = () => {
 const { slug } = useParams<{ slug: string }>();
 const { firebaseUser, account, myPlayers, getIdToken, signInWithGoogle } = useAuth();

 const [data, setData] = useState<TournamentDetailData | null>(null);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState<string | null>(null);
 const [notice, setNotice] = useState<string | null>(null);

 // Team Registration state
 const [teamName, setTeamName] = useState('');
 const [teamTag, setTeamTag] = useState('');
 const [rosterInput, setRosterInput] = useState('');
 const [regBusy, setRegBusy] = useState(false);

 // Verify Match modal
 const [verifyMatchId, setVerifyMatchId] = useState<number | null>(null);
 const [copsMatchIdInput, setCopsMatchIdInput] = useState('');
 const [overrideWinnerId, setOverrideWinnerId] = useState<string>('');
 const [verifyBusy, setVerifyBusy] = useState(false);
 const [verifyErr, setVerifyErr] = useState<string | null>(null);

 const [stageBusy, setStageBusy] = useState(false);
 const [pickemBusy, setPickemBusy] = useState(false);

 const load = async () => {
 if (!slug) return;
 setLoading(true);
 setError(null);
 try {
 const token = firebaseUser ? await getIdToken() : null;
 const res = await fetchTournamentDetail(slug, token);
 setData(res);
 } catch (err) {
 setError(err instanceof Error ? err.message : 'Unable to load tournament.');
 } finally {
 setLoading(false);
 }
 };

 useEffect(() => {
 void load();
 }, [slug, firebaseUser?.uid]);

 const teamById = useMemo(() => {
 const map = new Map<number, TournamentDetailData['teams'][number]>();
 if (data) {
 for (const tm of data.teams) map.set(tm.id, tm);
 }
 return map;
 }, [data]);

 const rounds = useMemo(() => {
 if (!data) return [];
 const grouped = new Map<number, TournamentDetailData['matches']>();
 for (const m of data.matches) {
 const list = grouped.get(m.roundNumber) ?? [];
 list.push(m);
 grouped.set(m.roundNumber, list);
 }
 return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
 }, [data]);

 const activeVerifyMatch = useMemo(
 () => data?.matches.find((m) => m.id === verifyMatchId) ?? null,
 [data, verifyMatchId]
 );

 const canManage = Boolean(data?.viewerIsOrganizer || account?.isAdmin);

 const handleRegisterTeam = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!slug) return;
 if (!firebaseUser) {
 await signInWithGoogle();
 return;
 }
 setRegBusy(true);
 setError(null);
 try {
 const token = await getIdToken();
 if (!token) throw new Error('Sign in required.');
 const ids = rosterInput
 .split(/[\s,]+/)
 .map((s) => Number(s.trim()))
 .filter((n) => Number.isInteger(n) && n > 0);
 await registerTournamentTeamApi(token, slug, {
 name: teamName,
 tag: teamTag,
 rosterCopsIds: ids,
 });
 setTeamName('');
 setTeamTag('');
 setRosterInput('');
 setNotice('Team registered and MMR computed from PostgreSQL.');
 await load();
 } catch (err) {
 setError(err instanceof Error ? err.message : 'Registration failed.');
 } finally {
 setRegBusy(false);
 }
 };

 const handleAdvanceStage = async (nextStatus: 'pickems_open' | 'in_progress') => {
 if (!slug || !firebaseUser) return;
 setStageBusy(true);
 setError(null);
 try {
 const token = await getIdToken();
 if (!token) throw new Error('Sign in required.');
 await advanceTournamentStageApi(token, slug, nextStatus);
 setNotice(
 nextStatus === 'pickems_open'
 ? 'Bracket seeded by Avg MMR and Pick\'ems are now open!'
 : 'Tournament is live! Captains can verify Match IDs below.'
 );
 await load();
 } catch (err) {
 setError(err instanceof Error ? err.message : 'Unable to advance stage.');
 } finally {
 setStageBusy(false);
 }
 };

 const handlePickem = async (teamId: number) => {
 if (!slug) return;
 if (!firebaseUser) {
 await signInWithGoogle();
 return;
 }
 setPickemBusy(true);
 setError(null);
 try {
 const token = await getIdToken();
 if (!token) throw new Error('Sign in required.');
 await submitTournamentPickemApi(token, slug, teamId);
 setNotice('Pick\'em champion selection saved!');
 await load();
 } catch (err) {
 setError(err instanceof Error ? err.message : 'Unable to save Pick\'em.');
 } finally {
 setPickemBusy(false);
 }
 };

 const handleVerifySubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!slug || !verifyMatchId || !firebaseUser) return;
 setVerifyBusy(true);
 setVerifyErr(null);
 try {
 const token = await getIdToken();
 if (!token) throw new Error('Sign in required.');
 const res = await verifyTournamentMatchApi(token, slug, verifyMatchId, {
 copsMatchId: copsMatchIdInput.trim() || undefined,
 organizerOverrideWinnerTeamId: overrideWinnerId ? Number(overrideWinnerId) : undefined,
 });

 if (res.disputed) {
 setVerifyErr(
 `Match flagged as DISPUTED: ${res.reason ?? 'Roster verification failed.'}`
 );
 await load();
 } else {
 setVerifyMatchId(null);
 setCopsMatchIdInput('');
 setOverrideWinnerId('');
 setNotice(
 res.tournamentCompleted
 ? `Finals verified! Tournament completed and ${res.pickemWinnersPaid ?? 0} winning Pick'em voters were paid.`
 : 'Match verified and winner advanced to the next round!'
 );
 await load();
 }
 } catch (err) {
 setVerifyErr(err instanceof Error ? err.message : 'Verification failed.');
 } finally {
 setVerifyBusy(false);
 }
 };

 if (loading) {
 return (
 <div className="space-y-4">
 <div className="h-32 rounded-xl bg-surface pebble-card animate-pulse" />
 <div className="h-72 rounded-xl bg-surface pebble-card animate-pulse" />
 </div>
 );
 }

 if (!data) {
 return (
 <div className="rounded-xl bg-surface pebble-card p-8 text-center space-y-3">
 <p className="text-sm font-semibold text-white">{error ?? 'Tournament not found.'}</p>
 <Link to="/tournaments" className="text-xs text-accent-text hover:underline">
 ← Back to Tournaments
 </Link>
 </div>
 );
 }

 const { tournament, teams, pickemTotalVotes, viewerPickem, viewerCaptainTeamId } = data;
 const championTeam = tournament.championTeamId ? teamById.get(tournament.championTeamId) : null;
 const verifiedIgn = myPlayers.find((p) => p.isVerified);

 const getRoundLabel = (roundNum: number, totalRounds: number): string => {
 if (roundNum === totalRounds) return 'Finals';
 if (roundNum === totalRounds - 1) return 'Semifinals';
 if (roundNum === totalRounds - 2) return 'Quarterfinals';
 return `Round ${roundNum}`;
 };

 return (
 <div className="space-y-6 pb-16">
 <div>
 <Link
 to="/tournaments"
 className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-accent-text mb-3"
 >
 <ArrowLeft className="w-3.5 h-3.5" />
 All Tournaments
 </Link>

 {/* Tournament Header */}
 <div className="rounded-xl bg-surface pebble-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
 <div className="space-y-1.5">
 <div className="flex flex-wrap items-center gap-2 text-xs">
 <span className="font-medium text-accent-text">
 {tournament.status.replace(/_/g, ' ')}
 </span>
 <span className="text-slate-600">·</span>
 <span className="text-ink-2 font-mono">
 {tournament.teamSize}v{tournament.teamSize} Single Elimination
 </span>
 <span className="text-slate-600">·</span>
 <span className="text-ink-2 tabular-nums">
 {teams.length}/{tournament.maxTeams} Teams
 </span>
 </div>
 <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
 {tournament.title}
 </h1>
 {tournament.description && (
 <p className="text-sm text-ink-2 max-w-2xl">{tournament.description}</p>
 )}
 </div>

 <div className="flex flex-wrap items-center gap-2 shrink-0">
 {canManage && tournament.status === 'registration' && (
 <button
 type="button"
 disabled={stageBusy || teams.length < 2}
 onClick={() => handleAdvanceStage('pickems_open')}
 className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-accent-btn text-accent-btn-fg text-slate-950 hover:opacity-90 disabled:opacity-40 cursor-pointer"
 >
 <Play className="w-3.5 h-3.5" />
 Seed Bracket &amp; Open Pick&apos;ems
 </button>
 )}
 {canManage &&
 (tournament.status === 'registration' || tournament.status === 'pickems_open') && (
 <button
 type="button"
 disabled={stageBusy || teams.length < 2}
 onClick={() => handleAdvanceStage('in_progress')}
 className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-transparent bg-inset text-accent-text hover:opacity-90/25 disabled:opacity-40 cursor-pointer"
 >
 Start Bracket Now
 </button>
 )}
 </div>
 </div>
 </div>

 {championTeam && (
 <div className="rounded-xl border border-transparent bg-inset p-4 flex items-center justify-between gap-3">
 <div className="flex items-center gap-3">
 <Crown className="w-6 h-6 text-accent-text shrink-0" />
 <div>
 <p className="text-xs font-medium text-accent-text">
 Tournament champion
 </p>
 <p className="text-lg font-bold text-white">
 [{championTeam.tag}] {championTeam.name}
 </p>
 </div>
 </div>
 <span className="text-xs text-accent-text font-mono">
 Pick&apos;em Payout: +{tournament.pickemRewardPoints} pts
 </span>
 </div>
 )}

 {notice && (
 <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
 {notice}
 </div>
 )}
 {error && (
 <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
 {error}
 </div>
 )}

 {/* Interactive Single-Elimination Bracket Tree */}
 {rounds.length > 0 && (
 <section className="rounded-xl bg-surface pebble-card p-5 space-y-4">
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
 <div>
 <h2 className="font-display text-lg font-bold text-white">Bracket Tree</h2>
 <p className="text-xs text-ink-2 mt-0.5">
 MMR-seeded bracket. After playing your custom match, captains submit the Critical Ops Match ID to auto-verify rosters and advance the winner.
 </p>
 </div>
 </div>

 <div className="overflow-x-auto pb-2">
 <div className="flex gap-6 min-w-max">
 {rounds.map(([roundNum, roundMatches]) => (
 <div key={roundNum} className="w-64 space-y-3">
 <div className="text-xs font-medium text-ink-2 border-b border-transparent pb-1.5">
 {getRoundLabel(roundNum, rounds.length)}
 </div>
 <div className="space-y-3">
 {roundMatches.map((m) => {
 const teamA = m.teamAId ? teamById.get(m.teamAId) : null;
 const teamB = m.teamBId ? teamById.get(m.teamBId) : null;
 const isCaptainOfSlot =
 viewerCaptainTeamId !== null &&
 (viewerCaptainTeamId === m.teamAId || viewerCaptainTeamId === m.teamBId);
 const canVerifySlot =
 Boolean(teamA && teamB) &&
 (canManage || (isCaptainOfSlot && m.status !== 'verified'));

 return (
 <div
 key={m.id}
 className={`rounded-lg border p-3 space-y-2 bg-inset ${
 m.status === 'disputed'
 ? 'border-red-500/50'
 : m.status === 'verified'
 ? 'border-emerald-500/30'
 : 'border-transparent'
 }`}
 >
 {/* Team A */}
 <div className="flex items-center justify-between text-xs gap-2">
 <span
 className={`truncate ${
 m.winnerTeamId && m.winnerTeamId === m.teamAId
 ? 'font-bold text-accent-text'
 : 'text-ink'
 }`}
 >
 {teamA ? (
 <>
 <span className="font-mono text-ink-2 mr-1">
 #{teamA.seed ?? '—'}
 </span>
 [{teamA.tag}] {teamA.name}
 </>
 ) : (
 <span className="text-slate-600">TBD / BYE</span>
 )}
 </span>
 <span className="font-mono font-bold text-ink tabular-nums">
 {m.scoreA !== null ? m.scoreA : '—'}
 </span>
 </div>

 {/* Team B */}
 <div className="flex items-center justify-between text-xs gap-2 border-t border-transparent pt-1.5">
 <span
 className={`truncate ${
 m.winnerTeamId && m.winnerTeamId === m.teamBId
 ? 'font-bold text-accent-text'
 : 'text-ink'
 }`}
 >
 {teamB ? (
 <>
 <span className="font-mono text-ink-2 mr-1">
 #{teamB.seed ?? '—'}
 </span>
 [{teamB.tag}] {teamB.name}
 </>
 ) : (
 <span className="text-slate-600">TBD / BYE</span>
 )}
 </span>
 <span className="font-mono font-bold text-ink tabular-nums">
 {m.scoreB !== null ? m.scoreB : '—'}
 </span>
 </div>

 {/* Slot Status & Verify Button */}
 <div className="pt-1.5 border-t border-transparent flex items-center justify-between text-[11px]">
 {m.status === 'verified' ? (
 <span className="inline-flex items-center gap-1 text-emerald-400">
 <CheckCircle2 className="w-3 h-3" />
 Verified
 {m.verifiedCopsMatchId && (
 <Link
 to={`/match/${m.verifiedCopsMatchId}`}
 className="text-accent-text hover:underline ml-1"
 >
 Scoreboard
 </Link>
 )}
 </span>
 ) : m.status === 'disputed' ? (
 <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
 <AlertTriangle className="w-3 h-3" />
 Disputed
 </span>
 ) : (
 <span className="text-ink-2">Pending</span>
 )}

 {canVerifySlot && (
 <button
 type="button"
 onClick={() => {
 setVerifyMatchId(m.id);
 setCopsMatchIdInput(m.verifiedCopsMatchId ?? '');
 setOverrideWinnerId('');
 setVerifyErr(null);
 }}
 className="text-accent-text hover:text-accent-text font-semibold cursor-pointer"
 >
 {m.status === 'disputed' ? 'Resolve' : 'Verify Match ID'}
 </button>
 )}
 </div>
 </div>
 );
 })}
 </div>
 </div>
 ))}
 </div>
 </div>
 </section>
 )}

 {/* Verify Match ID Modal */}
 {activeVerifyMatch && (
 <form
 onSubmit={handleVerifySubmit}
 className="rounded-xl bg-surface pebble-card border border-transparent p-5 space-y-4"
 >
 <div className="flex items-center justify-between">
 <h3 className="text-sm font-bold text-white flex items-center gap-2">
 <ShieldCheck className="w-4 h-4 text-accent-text" />
 Verify Bracket Match Result
 </h3>
 <button
 type="button"
 onClick={() => setVerifyMatchId(null)}
 className="text-ink-2 hover:text-white cursor-pointer"
 >
 <X className="w-4 h-4" />
 </button>
 </div>

 <p className="text-xs text-ink-2">
 Paste the 64-character Critical Ops Match ID played between{' '}
 <strong className="text-white">
 {teamById.get(activeVerifyMatch.teamAId ?? 0)?.name}
 </strong>{' '}
 and{' '}
 <strong className="text-white">
 {teamById.get(activeVerifyMatch.teamBId ?? 0)?.name}
 </strong>
 . The server checks archived matches first, then fetches from Critical Ops API via the rate-limited queue if needed.
 </p>

 {verifyErr && (
 <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
 {verifyErr}
 </div>
 )}

 <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
 <div>
 <label className="block text-xs text-ink-2 mb-1">Critical Ops Match ID</label>
 <input
 type="text"
 placeholder="Match ID"
 value={copsMatchIdInput}
 onChange={(e) => setCopsMatchIdInput(e.target.value)}
 className="w-full px-3 py-2 text-xs font-mono bg-inset rounded-lg text-white focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 {canManage && (
 <div>
 <label className="block text-xs text-ink-2 mb-1">
 Organizer Override Winner (optional for disputes/forfeits)
 </label>
 <select
 value={overrideWinnerId}
 onChange={(e) => setOverrideWinnerId(e.target.value)}
 className="w-full px-3 py-2 text-xs bg-inset rounded-lg text-white"
 >
 <option value="">Use Match ID Auto-Verification</option>
 {activeVerifyMatch.teamAId && (
 <option value={activeVerifyMatch.teamAId}>
 Award Win to {teamById.get(activeVerifyMatch.teamAId)?.name}
 </option>
 )}
 {activeVerifyMatch.teamBId && (
 <option value={activeVerifyMatch.teamBId}>
 Award Win to {teamById.get(activeVerifyMatch.teamBId)?.name}
 </option>
 )}
 </select>
 </div>
 )}
 </div>

 <div className="flex justify-end gap-2">
 <button
 type="button"
 onClick={() => setVerifyMatchId(null)}
 className="px-3 py-2 text-xs text-ink-2 hover:text-white cursor-pointer"
 >
 Cancel
 </button>
 <button
 type="submit"
 disabled={verifyBusy}
 className="px-4 py-2 text-xs font-semibold rounded-lg bg-accent-btn text-accent-btn-fg text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 {verifyBusy ? 'Verifying...' : 'Verify & Advance Winner'}
 </button>
 </div>
 </form>
 )}

 {/* Two-column Bottom: Pick'ems + Registered Teams / Registration Form */}
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
 {/* Pick'ems Card */}
 <section className="lg:col-span-5 rounded-xl bg-surface pebble-card p-5 space-y-4">
 <div className="flex items-center justify-between">
 <div>
 <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
 <Coins className="w-4 h-4 text-accent-text" />
 Champion Pick&apos;ems
 </h2>
 <p className="text-xs text-ink-2 mt-0.5">
 Pick the tournament winner before play starts to earn +{tournament.pickemRewardPoints} pts.
 </p>
 </div>
 <span className="text-xs text-ink-2 tabular-nums">
 {pickemTotalVotes} vote{pickemTotalVotes === 1 ? '' : 's'}
 </span>
 </div>

 {teams.length === 0 ? (
 <p className="text-xs text-ink-2 py-4">
 Teams will appear here for Pick&apos;em voting once registered.
 </p>
 ) : (
 <div className="space-y-2">
 {teams.map((tm) => {
 const pct =
 pickemTotalVotes > 0 ? Math.round((tm.pickemVotes / pickemTotalVotes) * 100) : 0;
 const isPicked = viewerPickem?.pickedWinnerTeamId === tm.id;
 const canVote =
 tournament.status === 'registration' || tournament.status === 'pickems_open';

 return (
 <button
 key={tm.id}
 type="button"
 disabled={!canVote || pickemBusy}
 onClick={() => handlePickem(tm.id)}
 className={`w-full text-left rounded-lg border p-3 transition ${
 isPicked
 ? 'ring-1 ring-inset ring-accent/40 bg-inset'
 : 'border-transparent bg-inset hover:opacity-90'
 } ${canVote ? 'cursor-pointer' : 'cursor-default'}`}
 >
 <div className="flex items-center justify-between text-xs">
 <span className="font-semibold text-white">
 [{tm.tag}] {tm.name}
 {isPicked && (
 <span className="ml-2 text-accent-text font-semibold">· Your Pick</span>
 )}
 </span>
 <span className="font-mono text-ink-2 tabular-nums">
 {pct}% ({tm.pickemVotes})
 </span>
 </div>
 <div className="mt-1.5 h-1.5 rounded-full bg-inset overflow-hidden">
 <div
 className="h-full bg-accent-btn text-accent-btn-fg rounded-full"
 style={{ width: `${pct}%` }}
 />
 </div>
 </button>
 );
 })}
 </div>
 )}
 </section>

 {/* Registered Teams & Team Registration Form */}
 <section className="lg:col-span-7 space-y-4">
 {tournament.status === 'registration' &&
 teams.length < tournament.maxTeams &&
 viewerCaptainTeamId === null && (
 <form
 onSubmit={handleRegisterTeam}
 className="rounded-xl bg-surface pebble-card p-5 space-y-3"
 >
 <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
 <Users className="w-4 h-4 text-accent-text" />
 Register Your Team
 </h2>
 <p className="text-xs text-ink-2">
 Captain&apos;s verified IGN{' '}
 {verifiedIgn ? (
 <span className="text-emerald-400 font-mono">
 ({verifiedIgn.username} · #{verifiedIgn.copsUserId})
 </span>
 ) : (
 '(verify in Account)'
 )}{' '}
 is automatically added to your roster.
 </p>

 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
 <div className="sm:col-span-2">
 <label className="block text-xs text-ink-2 mb-1">Team Name *</label>
 <input
 type="text"
 required
 maxLength={48}
 placeholder="e.g. Obsidian Five"
 value={teamName}
 onChange={(e) => setTeamName(e.target.value)}
 className="w-full px-3 py-2 text-xs bg-inset rounded-lg text-white focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>
 <div>
 <label className="block text-xs text-ink-2 mb-1">Tag (2–8 chars) *</label>
 <input
 type="text"
 required
 maxLength={8}
 placeholder="OBS"
 value={teamTag}
 onChange={(e) => setTeamTag(e.target.value)}
 className="w-full px-3 py-2 text-xs font-mono uppercase bg-inset rounded-lg text-white focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>
 </div>

 <div>
 <label className="block text-xs text-ink-2 mb-1">
 Teammate C-Ops User IDs (comma or space separated)
 </label>
 <input
 type="text"
 placeholder="e.g. 12345678, 23456789, 34567890"
 value={rosterInput}
 onChange={(e) => setRosterInput(e.target.value)}
 className="w-full px-3 py-2 text-xs font-mono bg-inset rounded-lg text-white focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div className="flex justify-end">
 <button
 type="submit"
 disabled={regBusy}
 className="px-4 py-2 text-xs font-semibold rounded-lg bg-accent-btn text-accent-btn-fg text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 {regBusy ? 'Registering...' : 'Register Team'}
 </button>
 </div>
 </form>
 )}

 <div className="rounded-xl bg-surface pebble-card overflow-hidden">
 <div className="px-5 py-3.5 border-b border-transparent flex items-center justify-between">
 <h2 className="font-display text-base font-bold text-white">
 Registered Teams ({teams.length}/{tournament.maxTeams})
 </h2>
 <span className="text-xs text-ink-2">Seeded by Avg MMR</span>
 </div>
 {teams.length === 0 ? (
 <div className="p-6 text-center text-xs text-ink-2">
 No teams registered yet.
 </div>
 ) : (
 <div className="divide-y divide-[var(--border-highlight)]">
 {teams.map((tm) => (
 <div key={tm.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
 <div>
 <div className="flex items-center gap-2 text-sm font-semibold text-white">
 {tm.seed && (
 <span className="font-mono text-xs text-ink-2">#{tm.seed}</span>
 )}
 <span className="font-mono text-accent-text">[{tm.tag}]</span>
 <span>{tm.name}</span>
 </div>
 <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
 {tm.roster.map((r) => (
 <Link
 key={r.copsUserId}
 to={`/p/${r.copsUserId}`}
 className="hover:text-accent-text"
 >
 {r.username}
 </Link>
 ))}
 </div>
 </div>
 <div className="text-right shrink-0">
 <div className="text-[11px] text-ink-2">Avg MMR</div>
 <div className="font-mono text-sm font-bold text-accent-text tabular-nums">
 {formatNumber(tm.avgMmr)}
 </div>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 </section>
 </div>
 </div>
 );
};

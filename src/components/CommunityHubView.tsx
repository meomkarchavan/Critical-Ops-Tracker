import {
  Check,
  CheckCircle2,
  ExternalLink,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../lib/AuthContext';
import {
  formatDecimal,
  formatNumber,
  formatRelativeTimestamp,
  getRankAccentClass,
  getRankLabel,
} from '../lib/constants';
import { getHumanErrorMessage, lookupSinglePlayer } from '../lib/copsApi';
import {
  createLfgPost,
  createSquadApi,
  deleteLfgPost,
  fetchCommunityLeaderboard,
  fetchHallOfFame,
  fetchLfgPosts,
  fetchMySquads,
  joinSquadApi,
  type CommunityBoardResponse,
  type HallOfFameResponse,
  type LfgPostItem,
  type SquadSummaryItem,
} from '../lib/hubApi';
import { t, type UiLang } from '../lib/i18n';
import type { Profile } from '../lib/types';
import { RankEmblem } from './RankEmblem';

interface CommunityHubViewProps {
  lang: UiLang;
  onSelectPlayerId: (userId: number) => void;
  onComparePlayer: (query: string) => void;
  onOpenAccount: () => void;
  onOpenSquad: (slug: string) => void;
  onNotify: (msg: string) => void;
}

type HubTab = 'leaderboard' | 'squads' | 'hall_of_fame' | 'lfg' | 'ban_checker';

const REGIONS = [
  { code: 'ALL', label: 'All Regions' },
  { code: 'IN', label: 'India (IN)' },
  { code: 'SG', label: 'Singapore / SEA' },
  { code: 'EU', label: 'Europe' },
  { code: 'NA', label: 'North America' },
  { code: 'SA', label: 'South America' },
  { code: 'ME', label: 'Middle East' },
  { code: 'AS', label: 'East Asia' },
  { code: 'OC', label: 'Oceania' },
];

const METRICS = [
  { key: 'mmr_gained', label: 'MMR Gained' },
  { key: 'mmr', label: 'Current MMR' },
  { key: 'kills', label: 'Kills' },
  { key: 'wins', label: 'Wins' },
  { key: 'headshots', label: 'Headshots' },
  { key: 'kd', label: 'Best K/D' },
] as const;

export function CommunityHubView({
  lang,
  onSelectPlayerId,
  onComparePlayer,
  onOpenAccount,
  onOpenSquad,
  onNotify,
}: CommunityHubViewProps) {
  const { firebaseUser, myPlayers, signInWithGoogle, getIdToken } = useAuth();
  const [activeTab, setActiveTab] = useState<HubTab>('leaderboard');

  const verifiedPlayers = myPlayers.filter((p) => p.isVerified);

  // Community leaderboard state
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'season'>('weekly');
  const [metric, setMetric] = useState<
    'mmr_gained' | 'mmr' | 'kills' | 'wins' | 'headshots' | 'kd'
  >('mmr_gained');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [rankFilter, setRankFilter] = useState('');
  const [board, setBoard] = useState<CommunityBoardResponse | null>(null);
  const [boardLoading, setBoardLoading] = useState(false);

  // Squads state
  const [mySquads, setMySquads] = useState<SquadSummaryItem[]>([]);
  const [squadsLoading, setSquadsLoading] = useState(false);
  const [newSquadName, setNewSquadName] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [squadBusy, setSquadBusy] = useState(false);

  // Hall of Fame state
  const [hof, setHof] = useState<HallOfFameResponse | null>(null);
  const [hofLoading, setHofLoading] = useState(false);

  // LFG state
  const [lfgPosts, setLfgPosts] = useState<LfgPostItem[]>([]);
  const [lfgLoading, setLfgLoading] = useState(false);
  const [onlyOpenInvites, setOnlyOpenInvites] = useState(false);
  const [lfgPlayerId, setLfgPlayerId] = useState<number | ''>('');
  const [lfgRole, setLfgRole] = useState('Entry Fragger');
  const [lfgRegion, setLfgRegion] = useState('IN');
  const [lfgDevice, setLfgDevice] = useState('Touch');
  const [lfgOpenFlag, setLfgOpenFlag] = useState(true);
  const [lfgNote, setLfgNote] = useState('');
  const [lfgSubmitting, setLfgSubmitting] = useState(false);

  // Ban Checker state
  const [banQuery, setBanQuery] = useState('');
  const [banChecking, setBanChecking] = useState(false);
  const [banProfile, setBanProfile] = useState<Profile | null>(null);
  const [banError, setBanError] = useState<string | null>(null);

  const loadBoard = useCallback(async () => {
    setBoardLoading(true);
    try {
      const data = await fetchCommunityLeaderboard({
        period,
        metric,
        region: regionFilter,
        rank: rankFilter,
      });
      setBoard(data);
    } catch {
      // Non-fatal
    } finally {
      setBoardLoading(false);
    }
  }, [period, metric, regionFilter, rankFilter]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  const loadMySquads = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    setSquadsLoading(true);
    try {
      const res = await fetchMySquads(token);
      setMySquads(res.squads);
    } catch {
      // Non-fatal
    } finally {
      setSquadsLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    if (activeTab === 'squads' && firebaseUser) {
      loadMySquads();
    }
  }, [activeTab, firebaseUser, loadMySquads]);

  useEffect(() => {
    if (activeTab === 'hall_of_fame' && !hof) {
      setHofLoading(true);
      fetchHallOfFame()
        .then(setHof)
        .catch(() => undefined)
        .finally(() => setHofLoading(false));
    }
  }, [activeTab, hof]);

  const loadLfg = useCallback(async () => {
    setLfgLoading(true);
    try {
      const res = await fetchLfgPosts(onlyOpenInvites);
      setLfgPosts(res.posts);
    } catch {
      // Ignore
    } finally {
      setLfgLoading(false);
    }
  }, [onlyOpenInvites]);

  useEffect(() => {
    if (activeTab === 'lfg') {
      loadLfg();
    }
  }, [activeTab, loadLfg]);

  useEffect(() => {
    if (myPlayers.length > 0 && lfgPlayerId === '') {
      setLfgPlayerId(myPlayers[0].copsUserId);
    }
  }, [myPlayers, lfgPlayerId]);

  const handleCreateSquad = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !newSquadName.trim()) return;
    setSquadBusy(true);
    try {
      const res = await createSquadApi(token, newSquadName.trim());
      setNewSquadName('');
      await loadMySquads();
      onNotify(`Created squad "${res.squad.name}"!`);
      onOpenSquad(res.squad.slug);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create squad.');
    } finally {
      setSquadBusy(false);
    }
  };

  const handleJoinSquad = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !joinCodeInput.trim()) return;
    setSquadBusy(true);
    try {
      const res = await joinSquadApi(token, joinCodeInput.trim());
      setJoinCodeInput('');
      await loadMySquads();
      onNotify(`Joined squad "${res.squadName}"!`);
      onOpenSquad(res.squadSlug);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to join squad.');
    } finally {
      setSquadBusy(false);
    }
  };

  const handlePublishLfg = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !lfgPlayerId || !lfgNote.trim()) return;
    setLfgSubmitting(true);
    try {
      await createLfgPost(token, {
        copsUserId: Number(lfgPlayerId),
        role: lfgRole,
        region: lfgRegion,
        inputDevice: lfgDevice,
        openToInvites: lfgOpenFlag,
        note: lfgNote.trim(),
      });
      setLfgNote('');
      await loadLfg();
      onNotify('Published LFG listing to the community board.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to publish LFG post.');
    } finally {
      setLfgSubmitting(false);
    }
  };

  const handleDeleteLfg = async (id: number) => {
    const token = await getIdToken();
    if (!token) return;
    try {
      await deleteLfgPost(token, id);
      await loadLfg();
      onNotify('Removed LFG listing.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to remove listing.');
    }
  };

  const handleBanCheck = async (e: FormEvent) => {
    e.preventDefault();
    if (!banQuery.trim()) return;
    setBanChecking(true);
    setBanError(null);
    setBanProfile(null);
    try {
      const prof = await lookupSinglePlayer(banQuery.trim());
      setBanProfile(prof);
    } catch (err) {
      setBanError(getHumanErrorMessage(err).message);
    } finally {
      setBanChecking(false);
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Header & Unified Verification Status Banner */}
      <section className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <div className="space-y-3">
          <h1 className="font-display text-4xl font-bold tracking-tight text-white">
            {t(lang, 'community_title')}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
            Verified Critical Ops players automatically archive matches &amp; MMR snapshots in
            PostgreSQL, compete on regional leaderboards, and form private Squads.
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {(
              [
                ['leaderboard', 'Community Leaderboard'],
                ['squads', 'Squads'],
                ['hall_of_fame', t(lang, 'hall_of_fame')],
                ['lfg', t(lang, 'lfg_board')],
                ['ban_checker', t(lang, 'ban_checker')],
              ] as Array<[HubTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === key
                    ? 'bg-amber-500 text-[#0A0D12]'
                    : 'border border-white/10 bg-[#121720] text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Compact Verification CTA Card (replaces redundant Register Your IGN form) */}
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4 lg:w-[340px] shrink-0">
          {verifiedPlayers.length > 0 ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Verified & Archiving
                </p>
                <p className="mt-0.5 text-sm font-semibold text-white">
                  {verifiedPlayers[0].username}
                </p>
                <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {board ? `${formatNumber(board.totalTrackedPlayers)} community players` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAccount}
                className="rounded-md border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-400 cursor-pointer"
              >
                Account
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-white">Claim & Verify Your IGN</p>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {board ? `${formatNumber(board.totalTrackedPlayers)} tracked` : ''}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Verify your Critical Ops IGN in your Account page to automatically archive matches,
                unlock C-Ops Rating, and join Squads.
              </p>
              <button
                type="button"
                onClick={firebaseUser ? onOpenAccount : signInWithGoogle}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {firebaseUser ? 'Verify IGN in Account' : 'Sign In & Verify IGN'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* TAB 1: COMMUNITY LEADERBOARD */}
      {activeTab === 'leaderboard' && (
        <section className="space-y-6">
          {board && (board.risingPlayer || board.topCommunityWeapons.length > 0) && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {board.risingPlayer && (
                <div className="flex items-center justify-between gap-4 rounded-xl border border-amber-500/25 bg-[#121720] p-5 lg:col-span-6">
                  <div className="flex items-center gap-3.5">
                    <RankEmblem
                      rank={board.risingPlayer.currentRank}
                      globalPosition={board.risingPlayer.globalPosition}
                      size={44}
                    />
                    <div>
                      <p className="text-xs font-semibold text-amber-400">
                        Rising Player of the{' '}
                        {period === 'daily' ? 'Day' : period === 'weekly' ? 'Week' : 'Season'}
                      </p>
                      <button
                        type="button"
                        onClick={() => onSelectPlayerId(board.risingPlayer!.copsUserId)}
                        className="font-display text-2xl font-bold text-white transition-colors hover:text-amber-400 cursor-pointer"
                      >
                        {board.risingPlayer.clanTag ? `[${board.risingPlayer.clanTag}] ` : ''}
                        {board.risingPlayer.username}
                      </button>
                      <p className="font-mono text-xs text-slate-400 tabular-nums">
                        {formatNumber(board.risingPlayer.currentMmr)} MMR ·{' '}
                        <span className="text-emerald-400">
                          {board.risingPlayer.mmrGained >= 0 ? '+' : ''}
                          {board.risingPlayer.mmrGained} MMR
                        </span>{' '}
                        · {formatDecimal(board.risingPlayer.kd)} K/D
                      </p>
                    </div>
                  </div>
                  <Trophy className="hidden h-7 w-7 shrink-0 text-amber-500/80 sm:block" />
                </div>
              )}

              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-6">
                <p className="text-xs font-semibold text-slate-300">
                  Community Most-Used Primary Weapons
                </p>
                {board.topCommunityWeapons.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    Verify your IGN in Account to populate community weapon meta rankings.
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs">
                    {board.topCommunityWeapons.slice(0, 5).map((w, idx) => (
                      <div key={w.weapon} className="flex items-baseline gap-1.5">
                        <span className="font-mono text-amber-400">#{idx + 1}</span>
                        <span className="font-medium text-white">{w.weapon}</span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          ({w.players} main)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#121720] p-3">
            <div className="flex flex-wrap items-center gap-1">
              {(['daily', 'weekly', 'season'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    period === p
                      ? 'bg-amber-500 text-[#0A0D12]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value as typeof metric)}
                className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
              >
                {METRICS.map((m) => (
                  <option key={m.key} value={m.key}>
                    Sort: {m.label}
                  </option>
                ))}
              </select>

              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
              >
                {REGIONS.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>

              <select
                value={rankFilter}
                onChange={(e) => setRankFilter(e.target.value)}
                className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="">All Ranks</option>
                {[8, 7, 6, 5, 4, 3, 2, 1, 0].map((r) => (
                  <option key={r} value={String(r)}>
                    {getRankLabel(r)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Community Table */}
          <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#121720]">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 pl-4 pr-2">#</th>
                  <th className="px-3 py-3">Player</th>
                  <th className="px-3 py-3">Rank</th>
                  <th className="px-3 py-3 text-right">MMR</th>
                  <th className="px-3 py-3 text-right">Delta</th>
                  <th className="px-3 py-3 text-right">K/D</th>
                  <th className="px-3 py-3 text-right">Kills</th>
                  <th className="px-3 py-3 text-right">HS %</th>
                  <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {boardLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={9} className="px-4 py-3.5">
                        <span className="inline-block h-4 w-full animate-pulse rounded bg-white/10" />
                      </td>
                    </tr>
                  ))
                ) : !board || board.entries.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-400">
                      No verified players found for this filter yet. Verify your Critical Ops IGN in
                      your Account page to join the board.
                    </td>
                  </tr>
                ) : (
                  board.entries.map((entry, idx) => (
                    <tr key={entry.copsUserId} className="transition-colors hover:bg-white/[0.03]">
                      <td className="py-3 pl-4 pr-2 font-mono text-xs text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => onSelectPlayerId(entry.copsUserId)}
                          className="font-medium text-white transition-colors hover:text-amber-400 cursor-pointer"
                        >
                          {entry.clanTag ? (
                            <span className="mr-1 font-mono text-xs text-amber-400">
                              [{entry.clanTag}]
                            </span>
                          ) : null}
                          {entry.username}
                        </button>
                        <p className="text-[11px] text-slate-500">
                          {entry.regionTag}
                          {entry.bestWeaponName ? ` · ${entry.bestWeaponName}` : ''}
                          {entry.isStreamer ? ' · Streamer' : ''}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="inline-flex items-center gap-2">
                          <RankEmblem
                            rank={entry.currentRank}
                            globalPosition={entry.globalPosition}
                            size={24}
                          />
                          <span
                            className={`text-xs font-semibold ${getRankAccentClass(entry.currentRank)}`}
                          >
                            {getRankLabel(entry.currentRank)}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-white tabular-nums">
                        {formatNumber(entry.currentMmr)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                          entry.mmrGained > 0
                            ? 'text-emerald-400'
                            : entry.mmrGained < 0
                              ? 'text-red-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {entry.mmrGained > 0 ? `+${entry.mmrGained}` : entry.mmrGained}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-200 tabular-nums">
                        {formatDecimal(entry.kd)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300 tabular-nums">
                        {formatNumber(entry.rankedKills)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-amber-400 tabular-nums">
                        {formatDecimal(entry.hsPct, 1)}%
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => onComparePlayer(String(entry.copsUserId))}
                          className="text-xs font-medium text-slate-400 hover:text-amber-400 cursor-pointer"
                        >
                          Compare
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: SQUADS / PRIVATE GROUPS */}
      {activeTab === 'squads' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Your Private Squads</h2>
              <p className="text-xs text-slate-400">
                Create friend or clan groups (up to 20 members) with invite links, 24h / 7d / Season
                leaderboards, and automated batched syncing.
              </p>
            </div>

            {!firebaseUser ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 text-center">
                <p className="text-xs text-slate-400">Sign in to view or create your Squads.</p>
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="mt-3 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
                >
                  Sign In with Google
                </button>
              </div>
            ) : squadsLoading ? (
              <div className="h-32 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
            ) : mySquads.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-8 text-center">
                <Users className="mx-auto h-7 w-7 text-slate-600" />
                <p className="mt-2 text-sm text-slate-300">You aren&apos;t in any squads yet.</p>
                <p className="mt-1 text-xs text-slate-500">
                  Create a new squad or enter an invite code on the right.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {mySquads.map((sq) => (
                  <button
                    key={sq.id}
                    type="button"
                    onClick={() => onOpenSquad(sq.slug)}
                    className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#121720] p-4 text-left transition-colors hover:border-amber-500/40 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xl font-bold text-white">{sq.name}</span>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                    </div>
                    <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
                      {sq.memberCount} / {sq.maxMembers} members · Code: {sq.inviteCode}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4 lg:col-span-5">
            {verifiedPlayers.length === 0 ? (
              <div className="rounded-xl border border-amber-500/30 bg-[#121720] p-5 space-y-2.5">
                <p className="text-xs font-semibold text-amber-400">Verified IGN Required</p>
                <p className="text-xs text-slate-400">
                  To prevent impersonation on squad leaderboards, verify your Critical Ops IGN in
                  your Account page before creating or joining a squad.
                </p>
                <button
                  type="button"
                  onClick={firebaseUser ? onOpenAccount : signInWithGoogle}
                  className="rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
                >
                  Verify IGN in Account
                </button>
              </div>
            ) : (
              <>
                <form
                  onSubmit={handleCreateSquad}
                  className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-3"
                >
                  <h3 className="font-display text-xl font-bold text-white">Create New Squad</h3>
                  <input
                    type="text"
                    maxLength={40}
                    value={newSquadName}
                    onChange={(e) => setNewSquadName(e.target.value)}
                    placeholder="e.g. SFGN Ranked Stack"
                    className="h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={squadBusy || newSquadName.trim().length < 2}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create Squad
                  </button>
                </form>

                <form
                  onSubmit={handleJoinSquad}
                  className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-3"
                >
                  <h3 className="font-display text-xl font-bold text-white">Join with Invite Code</h3>
                  <input
                    type="text"
                    maxLength={24}
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value)}
                    placeholder="Enter squad invite code (e.g. A1B2C3D4)"
                    className="h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs uppercase text-white focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={squadBusy || !joinCodeInput.trim()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Join Squad
                  </button>
                </form>
              </>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: HALL OF FAME */}
      {activeTab === 'hall_of_fame' && (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Community Hall of Fame</h2>
            <p className="text-xs text-slate-400">
              All-time records computed directly from permanently archived Critical Ops matches and
              verified profiles.
            </p>
          </div>

          {hofLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
                <p className="text-xs font-semibold text-amber-400">Most Kills in a Single Match</p>
                {hof?.mostKillsSingleMatch ? (
                  <>
                    <p className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
                      {hof.mostKillsSingleMatch.kills} Kills
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      <button
                        type="button"
                        onClick={() => onSelectPlayerId(hof.mostKillsSingleMatch!.copsUserId)}
                        className="font-semibold text-white hover:text-amber-400 cursor-pointer"
                      >
                        {hof.mostKillsSingleMatch.username ||
                          `Player #${hof.mostKillsSingleMatch.copsUserId}`}
                      </button>{' '}
                      · {hof.mostKillsSingleMatch.mapName} ·{' '}
                      {formatRelativeTimestamp(hof.mostKillsSingleMatch.endedAt)}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">Sync matches to claim this record.</p>
                )}
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
                <p className="text-xs font-semibold text-amber-400">Highest Single-Match Damage</p>
                {hof?.highestDamageSingleMatch ? (
                  <>
                    <p className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
                      {formatNumber(hof.highestDamageSingleMatch.damageDealt)} DMG
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      <button
                        type="button"
                        onClick={() => onSelectPlayerId(hof.highestDamageSingleMatch!.copsUserId)}
                        className="font-semibold text-white hover:text-amber-400 cursor-pointer"
                      >
                        {hof.highestDamageSingleMatch.username ||
                          `Player #${hof.highestDamageSingleMatch.copsUserId}`}
                      </button>{' '}
                      · {hof.highestDamageSingleMatch.mapName}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">Sync matches to claim this record.</p>
                )}
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
                <p className="text-xs font-semibold text-amber-400">Peak Tracked Community MMR</p>
                {hof?.highestCommunityMmr ? (
                  <div className="mt-2 flex items-center gap-3">
                    <RankEmblem
                      rank={hof.highestCommunityMmr.currentRank}
                      globalPosition={hof.highestCommunityMmr.globalPosition}
                      size={40}
                    />
                    <div>
                      <p className="font-mono text-3xl font-bold text-white tabular-nums">
                        {formatNumber(hof.highestCommunityMmr.currentMmr)} MMR
                      </p>
                      <button
                        type="button"
                        onClick={() => onSelectPlayerId(hof.highestCommunityMmr!.copsUserId)}
                        className="text-xs font-semibold text-slate-300 hover:text-amber-400 cursor-pointer"
                      >
                        {hof.highestCommunityMmr.username} ·{' '}
                        {getRankLabel(hof.highestCommunityMmr.currentRank)}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">Verify your IGN to claim this record.</p>
                )}
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
                <p className="text-xs font-semibold text-amber-400">Most Ranked Weapon Headshots</p>
                {hof?.mostHeadshots ? (
                  <>
                    <p className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
                      {formatNumber(hof.mostHeadshots.totalHeadshots)} HS
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      <button
                        type="button"
                        onClick={() => onSelectPlayerId(hof.mostHeadshots!.copsUserId)}
                        className="font-semibold text-white hover:text-amber-400 cursor-pointer"
                      >
                        {hof.mostHeadshots.username}
                      </button>{' '}
                      · Top Weapon: {hof.mostHeadshots.bestWeaponName ?? '—'}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">Verify your IGN to claim this record.</p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 5: SCRIM FINDER & LFG BOARD */}
      {activeTab === 'lfg' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Active Squad & Scrim Listings
                </h2>
                <p className="text-xs text-slate-400">
                  Find ranked teammates or 5v5 scrim opponents filtered by invite availability.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyOpenInvites}
                  onChange={(e) => setOnlyOpenInvites(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Open to Invites Only</span>
              </label>
            </div>

            {lfgLoading ? (
              <div className="h-32 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
            ) : lfgPosts.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#121720] px-6 py-12 text-center text-sm text-slate-400">
                <Users className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                No LFG posts yet. Publish the first squad listing on the right.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#121720]">
                {lfgPosts.map((post) => (
                  <div
                    key={post.id}
                    className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-3">
                      <RankEmblem rank={post.rank} size={32} />
                      <div>
                        <div className="flex flex-wrap items-center gap-x-2 text-xs">
                          <button
                            type="button"
                            onClick={() => onSelectPlayerId(post.copsUserId)}
                            className="text-sm font-semibold text-white hover:text-amber-400 cursor-pointer"
                          >
                            {post.username}
                          </button>
                          <span className="text-slate-500">·</span>
                          <span className="font-mono text-amber-400 tabular-nums">
                            {formatNumber(post.mmr)} MMR
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-300">{post.role}</span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-400">
                            {post.region} · {post.inputDevice}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-300">{post.note}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {post.openToInvites && (
                        <span className="text-[11px] font-medium text-emerald-400">
                          Open to Invites
                        </span>
                      )}
                      {firebaseUser && post.ownerUid === firebaseUser.uid && (
                        <button
                          type="button"
                          onClick={() => handleDeleteLfg(post.id)}
                          className="rounded-md border border-red-500/25 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/10 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-4 self-start">
            <h3 className="font-display text-xl font-bold text-white">Post LFG Listing</h3>
            {!firebaseUser ? (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="mt-4 w-full rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
              >
                Sign In to Post LFG
              </button>
            ) : myPlayers.length === 0 ? (
              <div className="mt-3 space-y-2.5">
                <p className="text-xs text-slate-400">
                  Verify your Critical Ops IGN in your Account page first so your rank & MMR attach
                  to your post.
                </p>
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
                >
                  Verify IGN in Account
                </button>
              </div>
            ) : (
              <form onSubmit={handlePublishLfg} className="mt-4 space-y-3">
                <div>
                  <label className="block text-[11px] text-slate-400">Profile</label>
                  <select
                    value={lfgPlayerId}
                    onChange={(e) => setLfgPlayerId(Number(e.target.value))}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white"
                  >
                    {myPlayers.map((p) => (
                      <option key={p.copsUserId} value={p.copsUserId}>
                        {p.username} ({formatNumber(p.currentMmr)} MMR)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400">Role</label>
                    <select
                      value={lfgRole}
                      onChange={(e) => setLfgRole(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-2 text-xs text-white"
                    >
                      <option>Entry Fragger</option>
                      <option>IGL</option>
                      <option>AWPer / Sniper</option>
                      <option>Support</option>
                      <option>Flex</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">Device</label>
                    <select
                      value={lfgDevice}
                      onChange={(e) => setLfgDevice(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-2 text-xs text-white"
                    >
                      <option>Touch</option>
                      <option>Gamepad</option>
                      <option>Keyboard & Mouse</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400">Region</label>
                  <select
                    value={lfgRegion}
                    onChange={(e) => setLfgRegion(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-2 text-xs text-white"
                  >
                    {REGIONS.filter((r) => r.code !== 'ALL').map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400">Note</label>
                  <textarea
                    rows={3}
                    maxLength={180}
                    value={lfgNote}
                    onChange={(e) => setLfgNote(e.target.value)}
                    placeholder="Looking for 2 Diamond+ teammates for ranked grind tonight..."
                    className="mt-1 w-full rounded-md border border-white/10 bg-[#0A0D12] p-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lfgOpenFlag}
                    onChange={(e) => setLfgOpenFlag(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>Open to Friend / Clan Invites</span>
                </label>

                <button
                  type="submit"
                  disabled={lfgSubmitting || !lfgNote.trim()}
                  className="w-full rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  {lfgSubmitting ? 'Publishing...' : 'Publish Listing'}
                </button>
              </form>
            )}
          </div>
        </section>
      )}

      {/* TAB 6: PUBLIC ACCOUNT STANDING (BAN) CHECKER */}
      {activeTab === 'ban_checker' && (
        <section className="mx-auto max-w-2xl rounded-xl border border-white/[0.08] bg-[#121720] p-6">
          <h2 className="font-display text-2xl font-bold text-white">
            Public Account Standing Checker
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Verify whether a Critical Ops account has an active restriction reported by the official
            Critical Ops Public API. Displays neutral official status only.
          </p>

          <form onSubmit={handleBanCheck} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={banQuery}
                onChange={(e) => setBanQuery(e.target.value)}
                placeholder="Enter exact Critical Ops IGN or User ID..."
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={banChecking || !banQuery.trim()}
              className="h-10 rounded-md bg-amber-500 px-5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              {banChecking ? 'Checking...' : 'Check Status'}
            </button>
          </form>

          {banError && <p className="mt-3 text-xs text-red-400">{banError}</p>}

          {banProfile && (
            <div className="mt-5 rounded-lg border border-white/[0.08] bg-[#0A0D12] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <button
                    type="button"
                    onClick={() => onSelectPlayerId(banProfile.basic_info.user_id)}
                    className="font-display text-2xl font-bold text-white hover:text-amber-400 cursor-pointer"
                  >
                    {banProfile.clan?.basic_info?.tag
                      ? `[${banProfile.clan.basic_info.tag}] `
                      : ''}
                    {banProfile.basic_info.name}
                  </button>
                  <p className="font-mono text-xs text-slate-400">
                    ID {banProfile.basic_info.user_id} · Level{' '}
                    {banProfile.basic_info.player_level.level}
                  </p>
                </div>

                {banProfile.ban ? (
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-red-400">
                    <ShieldAlert className="h-4 w-4" />
                    <span>
                      Restriction Active · Type {banProfile.ban.type} ·{' '}
                      {banProfile.ban.days_left > 0
                        ? `${banProfile.ban.days_left}d remaining`
                        : 'Permanent'}
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-400">
                    <ShieldCheck className="h-4 w-4" />
                    <span>No Active Ban Reported</span>
                  </div>
                )}
              </div>

              <div className="mt-3 flex items-center gap-3 border-t border-white/[0.06] pt-3 text-xs text-slate-400">
                <Check className="h-3.5 w-3.5 text-slate-500" />
                <span>
                  Friend invites: {banProfile.blocked_friend_requests ? 'Blocked' : 'Open'} · Clan
                  invites: {banProfile.blocked_clan_requests ? 'Blocked' : 'Open'}
                </span>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

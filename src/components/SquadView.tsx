import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  Copy,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { formatDecimal, formatNumber, getRankAccentClass, getRankLabel } from '../lib/constants';
import {
  fetchSquadDetail,
  joinSquadApi,
  regenerateSquadInviteApi,
  removeSquadMemberApi,
  type SquadDetailResponse,
} from '../lib/hubApi';
import { RankEmblem } from './RankEmblem';

interface SquadViewProps {
  slug?: string;
  onBack: () => void;
  onSelectPlayerId: (userId: number) => void;
  onNotify: (msg: string) => void;
}

export function SquadView({ slug: slugProp, onBack, onSelectPlayerId, onNotify }: SquadViewProps) {
  const { slug: paramSlug } = useParams<{ slug: string }>();
  const slug = slugProp ?? paramSlug ?? '';
  const { firebaseUser, getIdToken, signInWithGoogle } = useAuth();
  const [period, setPeriod] = useState<'24h' | '7d' | 'season'>('7d');
  const [detail, setDetail] = useState<SquadDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');
  const [sortKey, setSortKey] = useState<
    'username' | 'currentMmr' | 'mmrGained' | 'avgCopsRating' | 'winRate' | 'kills' | 'matchesPlayed'
  >('currentMmr');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (
    key:
      | 'username'
      | 'currentMmr'
      | 'mmrGained'
      | 'avgCopsRating'
      | 'winRate'
      | 'kills'
      | 'matchesPlayed'
  ) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'username' ? 'asc' : 'desc');
    }
  };

  const filteredMembers = useMemo(() => {
    const members = detail?.members ?? [];
    const q = rosterSearch.trim().toLowerCase();
    const filtered = q
      ? members.filter(
          (m) =>
            m.username.toLowerCase().includes(q) ||
            (m.clanTag ? m.clanTag.toLowerCase().includes(q) : false)
        )
      : members;
    return [...filtered].sort((a, b) => {
      let diff = 0;
      if (sortKey === 'username') {
        diff = a.username.localeCompare(b.username);
      } else if (sortKey === 'avgCopsRating') {
        diff = (a.avgCopsRating ?? -1) - (b.avgCopsRating ?? -1);
      } else {
        diff = a[sortKey] - b[sortKey];
      }
      return sortDir === 'desc' ? -diff : diff;
    });
  }, [detail?.members, rosterSearch, sortKey, sortDir]);

  const loadSquad = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetchSquadDetail(slug, period, token);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Squad not found.');
    } finally {
      setLoading(false);
    }
  }, [slug, period, getIdToken]);

  useEffect(() => {
    loadSquad();
  }, [loadSquad]);

  const handleCopyInvite = async () => {
    if (!detail) return;
    const url = `${window.location.origin}/squad/${detail.squad.slug}?invite=${detail.squad.inviteCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onNotify(`Copied invite link (Code: ${detail.squad.inviteCode}).`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify(`Invite code: ${detail.squad.inviteCode}`);
    }
  };

  const handleJoinSquad = async () => {
    if (!detail) return;
    const token = await getIdToken();
    if (!token) {
      await signInWithGoogle();
      return;
    }
    setBusy(true);
    try {
      await joinSquadApi(token, detail.squad.inviteCode);
      await loadSquad();
      onNotify(`Joined squad ${detail.squad.name}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to join squad.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateInvite = async () => {
    if (!detail) return;
    const token = await getIdToken();
    if (!token) return;
    setBusy(true);
    try {
      const res = await regenerateSquadInviteApi(token, detail.squad.id);
      await loadSquad();
      onNotify(`New squad invite code generated: ${res.inviteCode}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to regenerate invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (targetUid: string) => {
    if (!detail) return;
    const token = await getIdToken();
    if (!token) return;
    setBusy(true);
    try {
      await removeSquadMemberApi(token, detail.squad.id, targetUid);
      await loadSquad();
      onNotify('Updated squad roster.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to remove member.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !detail) {
    return (
      <div className="space-y-4 pb-16">
        <div className="h-32 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
        <div className="h-72 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center space-y-4">
        <p className="text-sm text-red-400">{error ?? 'Squad not found.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-4 py-2 text-xs font-semibold text-white hover:border-amber-500/40 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Community Hub
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Community Hub
        </button>
      </div>

      {/* Squad Banner */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs text-amber-400 font-semibold">
              <Users className="h-4 w-4" />
              <span>Private Squad · {detail.squad.memberCount} / {detail.squad.maxMembers} Members</span>
            </div>
            <h1 className="mt-1 font-display text-4xl font-bold tracking-tight text-white">
              {detail.squad.name}
            </h1>
            <p className="mt-1 font-mono text-xs text-slate-400">
              Invite Code: <span className="text-amber-300">{detail.squad.inviteCode}</span> ·
              Auto-synced via batched 1-call refresh every 30 min
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              Copy Invite Link
            </button>

            {!detail.isMember && detail.squad.memberCount < detail.squad.maxMembers && (
              <button
                type="button"
                disabled={busy}
                onClick={handleJoinSquad}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Join Squad
              </button>
            )}

            {detail.isOwner && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRegenerateInvite}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-400 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate Code
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Timeframe Toggle */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121720] p-1">
          {(
            [
              ['24h', '24 Hours'],
              ['7d', '7 Days'],
              ['season', 'Season'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                period === key ? 'bg-amber-500 text-[#0A0D12]' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Search & Squad Ranked Leaderboard Table */}
      <div className="flex items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={rosterSearch}
            onChange={(e) => setRosterSearch(e.target.value)}
            placeholder="Filter roster by player or tag..."
            className="w-full rounded-lg border border-white/[0.08] bg-[#121720] py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
          />
        </div>
        <span className="text-xs text-slate-400 tabular-nums shrink-0">
          {filteredMembers.length} / {detail.members.length} members
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#121720]">
        <table className="w-full min-w-[780px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
              <th className="py-3 pl-4 pr-2">#</th>
              <th className="px-3 py-3">
                <button
                  type="button"
                  onClick={() => toggleSort('username')}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  Player <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3">Rank</th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('currentMmr')}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  MMR <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('mmrGained')}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  MMR Gained <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('avgCopsRating')}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  C-Ops Rating <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('winRate')}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  Win Rate <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('kills')}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  Kills <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="py-3 pl-3 pr-4 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('matchesPlayed')}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  Matches <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {filteredMembers.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-400">
                  No squad members match "{rosterSearch}".
                </td>
              </tr>
            ) : (
              filteredMembers.map((m, idx) => (
              <tr key={m.copsUserId} className="hover:bg-white/[0.03]">
                <td className="py-3 pl-4 pr-2 font-mono text-xs text-slate-400 tabular-nums">
                  {idx + 1}
                </td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectPlayerId(m.copsUserId)}
                      className="font-semibold text-white hover:text-amber-400 cursor-pointer"
                    >
                      {m.clanTag ? `[${m.clanTag}] ` : ''}
                      {m.username}
                    </button>
                    {m.role === 'owner' && (
                      <span className="font-mono text-[10px] uppercase text-amber-400">Owner</span>
                    )}
                    {detail.isOwner && m.role !== 'owner' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.userUid)}
                        title="Remove from squad"
                        className="text-slate-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {!detail.isOwner && firebaseUser?.uid === m.userUid && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.userUid)}
                        className="text-[11px] text-red-400 hover:underline cursor-pointer"
                      >
                        Leave
                      </button>
                    )}
                  </div>
                </td>
                <td className="px-3 py-3">
                  <div className="inline-flex items-center gap-2">
                    <RankEmblem rank={m.currentRank} size={22} />
                    <span className={`text-xs font-semibold ${getRankAccentClass(m.currentRank)}`}>
                      {getRankLabel(m.currentRank)}
                    </span>
                  </div>
                </td>
                <td className="px-3 py-3 text-right font-mono text-white tabular-nums">
                  {formatNumber(m.currentMmr)}
                </td>
                <td
                  className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                    m.mmrGained > 0
                      ? 'text-emerald-400'
                      : m.mmrGained < 0
                        ? 'text-red-400'
                        : 'text-slate-500'
                  }`}
                >
                  {m.mmrGained > 0 ? `+${m.mmrGained}` : m.mmrGained}
                </td>
                <td className="px-3 py-3 text-right font-mono font-semibold text-amber-400 tabular-nums">
                  {m.avgCopsRating !== null ? formatDecimal(m.avgCopsRating, 2) : '—'}
                </td>
                <td className="px-3 py-3 text-right font-mono text-slate-200 tabular-nums">
                  {formatDecimal(m.winRate, 1)}%
                </td>
                <td className="px-3 py-3 text-right font-mono text-slate-300 tabular-nums">
                  {formatNumber(m.kills)}
                </td>
                <td className="py-3 pl-3 pr-4 text-right font-mono text-slate-400 tabular-nums">
                  {m.matchesPlayed}
                </td>
              </tr>
            ))
            )}
          </tbody>
        </table>
      </div>

      {/* Frequent Teammates Suggestions */}
      {detail.frequentTeammates.length > 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
          <h2 className="font-display text-xl font-bold text-white">
            Frequent Teammates to Invite
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Players who frequently appear in the same archived party with squad members — share your invite link to bring them in.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {detail.frequentTeammates.map((ft) => (
              <div
                key={ft.copsUserId}
                className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0A0D12] px-3.5 py-2.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => onSelectPlayerId(ft.copsUserId)}
                  className="font-semibold text-white hover:text-amber-400 truncate cursor-pointer"
                >
                  {ft.username}
                </button>
                <span className="font-mono text-slate-400 tabular-nums shrink-0">
                  {ft.gamesTogether}g together
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

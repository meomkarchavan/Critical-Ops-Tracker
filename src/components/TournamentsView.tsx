import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  Calendar,
  Coins,
  Plus,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import {
  createTournamentApi,
  fetchTournaments,
  type TournamentSummaryItem,
} from '../lib/hubApi';

function statusMeta(status: string): { label: string; className: string } {
  switch (status) {
    case 'registration':
      return { label: 'Registration Open', className: 'text-emerald-400' };
    case 'pickems_open':
      return { label: 'Pick\'ems Open', className: 'text-amber-400' };
    case 'in_progress':
      return { label: 'In Progress', className: 'text-sky-400' };
    case 'completed':
      return { label: 'Completed', className: 'text-slate-400' };
    default:
      return { label: status, className: 'text-slate-400' };
  }
}

export const TournamentsView: React.FC = () => {
  const { firebaseUser, getIdToken, signInWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [tournaments, setTournaments] = useState<TournamentSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Create Tournament form
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [maxTeams, setMaxTeams] = useState<number>(8);
  const [teamSize, setTeamSize] = useState<number>(5);
  const [pickemRewardPoints, setPickemRewardPoints] = useState<number>(300);
  const [startsAt, setStartsAt] = useState(() => {
    const d = new Date(Date.now() + 24 * 3600_000);
    return d.toISOString().slice(0, 16);
  });
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchTournaments(statusFilter);
      setTournaments(res.tournaments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tournaments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    setCreating(true);
    setCreateErr(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Sign in required.');
      const res = await createTournamentApi(token, {
        title,
        description,
        maxTeams,
        teamSize,
        pickemRewardPoints,
        startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
      });
      setShowCreate(false);
      navigate(`/tournaments/${res.tournament.slug}`);
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Unable to create tournament.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
            Community Brackets &amp; Pick&apos;ems
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mt-1">
            Tournaments
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            MMR-seeded single-elimination brackets with automatic Match ID roster verification and community Pick&apos;em point rewards.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition whitespace-nowrap shrink-0 cursor-pointer"
        >
          {showCreate ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showCreate ? 'Close Form' : 'Create Tournament'}
        </button>
      </div>

      {/* Create Tournament Drawer */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl bg-[#121720] border border-amber-500/40 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white">Host a Verified Community Tournament</h2>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              Verified IGN or Admin required
            </span>
          </div>

          {createErr && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              {createErr}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Tournament Title *</label>
              <input
                type="text"
                required
                maxLength={90}
                placeholder="e.g. Weekend Bureau 5v5 Invitational"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Start Date &amp; Time</label>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Max Teams</label>
                <select
                  value={maxTeams}
                  onChange={(e) => setMaxTeams(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-white"
                >
                  <option value={4}>4 Teams</option>
                  <option value={8}>8 Teams</option>
                  <option value={16}>16 Teams</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Team Size</label>
                <select
                  value={teamSize}
                  onChange={(e) => setTeamSize(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-white"
                >
                  <option value={1}>1v1</option>
                  <option value={2}>2v2</option>
                  <option value={3}>3v3</option>
                  <option value={5}>5v5</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Pick&apos;em Pts</label>
                <input
                  type="number"
                  min={50}
                  max={2000}
                  step={50}
                  value={pickemRewardPoints}
                  onChange={(e) => setPickemRewardPoints(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-white tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Rules / Description</label>
              <input
                type="text"
                maxLength={600}
                placeholder="e.g. Custom Defuse, captains verify Match ID after each map"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3 py-2 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              {creating ? 'Creating...' : 'Create Bracket'}
            </button>
          </div>
        </form>
      )}

      {/* Status Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { key: 'all', label: 'All' },
          { key: 'registration', label: 'Registration' },
          { key: 'pickems_open', label: 'Pick\'ems Open' },
          { key: 'in_progress', label: 'In Progress' },
          { key: 'completed', label: 'Completed' },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatusFilter(f.key)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition cursor-pointer ${
              statusFilter === f.key
                ? 'bg-amber-500 text-[#0A0D12]'
                : 'bg-[#121720] border border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-[#121720] border border-white/[0.08] animate-pulse" />
          ))}
        </div>
      ) : tournaments.length === 0 ? (
        <div className="rounded-xl bg-[#121720] border border-white/[0.08] p-10 text-center space-y-2">
          <Award className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-white">No tournaments yet</p>
          <p className="text-xs text-slate-400">
            Create the first community bracket with MMR seeding and Match ID result verification.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tournaments.map((t) => {
            const st = statusMeta(t.status);
            return (
              <Link
                key={t.id}
                to={`/tournaments/${t.slug}`}
                className="group rounded-xl bg-[#121720] border border-white/[0.08] hover:border-amber-500/45 p-5 flex flex-col justify-between gap-4 transition"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-semibold ${st.className}`}>{st.label}</span>
                    <span className="font-mono text-slate-500">
                      {t.teamSize}v{t.teamSize} · Single Elim
                    </span>
                  </div>
                  <h2 className="font-display text-lg font-bold text-white group-hover:text-amber-400 transition">
                    {t.title}
                  </h2>
                  {t.description && (
                    <p className="text-xs text-slate-400 line-clamp-2">{t.description}</p>
                  )}
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-slate-500" />
                    {t.teamCount}/{t.maxTeams} teams
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                    <Coins className="w-3.5 h-3.5" />
                    +{t.pickemRewardPoints} pts
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-500" />
                    {new Date(t.startsAt).toLocaleDateString()}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};

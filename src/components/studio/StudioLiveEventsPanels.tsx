import {
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  Dices,
  ExternalLink,
  Flame,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Skull,
  Sparkles,
  Square,
  Swords,
  Trash2,
  Trophy,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/AuthContext';
import {
  cancelLiveDuelApi,
  cancelMarathonApi,
  createGauntletApi,
  createLiveDuelApi,
  createMarathonApi,
  endGauntletApi,
  fetchLiveDuels,
  fetchMyGauntlets,
  fetchMyMarathons,
  fetchRouletteConfig,
  fetchStudioHype,
  refreshMarathonApi,
  resolveRouletteSpinApi,
  saveRouletteConfigApi,
  saveStudioHypeApi,
  settleLiveDuelApi,
  startLiveDuelApi,
  startMarathonApi,
  triggerRouletteSpinApi,
  triggerStudioHypeTestApi,
  type HypeOverlayStateDto,
  type LiveDuelDto,
  type MyStreamerProfileResponse,
  type RouletteOptionDto,
  type RouletteSpinDto,
  type StreamGauntletDto,
  type WeaponMarathonDto,
  type WeaponMarathonTargetDto,
} from '../../lib/hubApi';
import { DEFAULT_ROULETTE_OPTIONS, MARATHON_PRESETS } from '../../lib/liveEventsHelpers';

function CopyOverlayBar({
  label,
  url,
  onNotify,
}: {
  label: string;
  url: string;
  onNotify: (msg: string) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onNotify(`Copied ${label} URL.`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#0A0D12] px-3.5 py-2.5 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-white">{label}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-1 text-[11px] text-slate-200 hover:text-amber-400 whitespace-nowrap cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            Copy OBS URL
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-amber-400 hover:underline whitespace-nowrap"
          >
            Preview <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
      <p className="truncate font-mono text-[11px] text-slate-400">{url}</p>
    </div>
  );
}

// ============================================================================
// 1. WEAPON MARATHON STUDIO PANEL
// ============================================================================
export function MarathonStudioPanel({ onNotify }: { onNotify: (msg: string) => void }) {
  const { getIdToken } = useAuth();
  const [list, setList] = useState<WeaponMarathonDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [title, setTitle] = useState('Pistol to Sniper Challenge');
  const [mode, setMode] = useState<'solo' | 'race'>('solo');
  const [gameType, setGameType] = useState<1 | 2>(1);
  const [opponentQuery, setOpponentQuery] = useState('');
  const [targets, setTargets] = useState<WeaponMarathonTargetDto[]>(MARATHON_PRESETS[0].targets);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetchMyMarathons(token);
      setList(res.marathons);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyPreset = (presetId: string) => {
    const preset = MARATHON_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setTitle(preset.name);
    setTargets(preset.targets.map((t) => ({ ...t })));
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) return;
    setCreating(true);
    try {
      await createMarathonApi(token, {
        title,
        mode,
        gameType,
        targets,
        opponentQuery: mode === 'race' ? opponentQuery : undefined,
      });
      onNotify('Weapon Marathon created! Click "Start & Snapshot" to lock starting weapon totals.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create Weapon Marathon.');
    } finally {
      setCreating(false);
    }
  };

  const handleStart = async (id: number) => {
    const token = await getIdToken();
    if (!token) return;
    setBusyId(id);
    try {
      await startMarathonApi(token, id);
      onNotify('Baseline weapon stats snapshotted via C-Ops queue! Marathon is now LIVE.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to start marathon.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefresh = async (id: number) => {
    const token = await getIdToken();
    if (!token) return;
    setBusyId(id);
    try {
      await refreshMarathonApi(token, id);
      onNotify('Weapon progress refreshed from latest C-Ops weapon stats.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to refresh marathon.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (id: number) => {
    const token = await getIdToken();
    if (!token) return;
    setBusyId(id);
    try {
      await cancelMarathonApi(token, id);
      onNotify('Weapon Marathon cancelled.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to cancel marathon.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Crosshair className="h-4 w-4 text-amber-400" />
              <h2 className="font-display text-2xl font-bold text-white">
                Weapon Marathon & 2-Player Race
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Snapshots your exact C-Ops weapon stats at start and diffs live progress automatically
              on every sync. Share one public OBS overlay URL for 2-Player Races.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {MARATHON_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="rounded-md border border-white/10 bg-[#0A0D12] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-amber-500/40 hover:text-amber-300 whitespace-nowrap cursor-pointer"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Marathon Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Format</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value === 'race' ? 'race' : 'solo')}
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
              >
                <option value="solo">Solo Checklist + Stopwatch</option>
                <option value="race">2-Player Weapon Race (Shared OBS URL)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Queue Mode</label>
              <select
                value={gameType}
                onChange={(e) => setGameType(Number(e.target.value) === 2 ? 2 : 1)}
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
              >
                <option value={1}>Ranked Weapons</option>
                <option value={2}>Casual / Custom Weapons</option>
              </select>
            </div>
          </div>

          {mode === 'race' && (
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Rival Streamer / Player IGN or C-Ops User ID
              </label>
              <input
                type="text"
                value={opponentQuery}
                onChange={(e) => setOpponentQuery(e.target.value)}
                placeholder="e.g. RivalIGN or 12345678"
                required
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
              />
            </div>
          )}

          {/* Weapon target rows */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                Weapon Targets ({targets.length}/8)
              </span>
              {targets.length < 8 && (
                <button
                  type="button"
                  onClick={() =>
                    setTargets((prev) => [...prev, { weapon: 'AK-47', metric: 'kills', target: 10 }])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:text-amber-300 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Weapon
                </button>
              )}
            </div>
            <div className="space-y-2">
              {targets.map((t, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_120px_90px_auto] gap-2 items-center">
                  <input
                    type="text"
                    value={t.weapon}
                    onChange={(e) =>
                      setTargets((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, weapon: e.target.value } : row))
                      )
                    }
                    placeholder="Weapon (e.g. Deagle, AK-47, URatio)"
                    className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white"
                  />
                  <select
                    value={t.metric}
                    onChange={(e) =>
                      setTargets((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, metric: e.target.value === 'headshots' ? 'headshots' : 'kills' }
                            : row
                        )
                      )
                    }
                    className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-2 text-xs text-white"
                  >
                    <option value="kills">Kills</option>
                    <option value="headshots">Headshots</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={t.target}
                    onChange={(e) =>
                      setTargets((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, target: Math.max(1, Number(e.target.value) || 1) } : row
                        )
                      )
                    }
                    className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 font-mono text-xs text-white tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={targets.length <= 1}
                    onClick={() => setTargets((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-slate-400 hover:text-red-400 disabled:opacity-30 cursor-pointer"
                    aria-label="Remove target"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {creating ? 'Creating...' : 'Create Weapon Marathon'}
          </button>
        </form>
      </section>

      {/* Active & Recent Marathons */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-xl font-bold text-white">Your Weapon Marathons</h3>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {list.length === 0 ? (
          <p className="text-xs text-slate-400">
            No marathons yet. Pick a preset above and click Create Weapon Marathon.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {list.map((m) => {
              const url = `${window.location.origin}/overlay/marathon/${m.slug}`;
              return (
                <div key={m.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-lg font-bold text-white">{m.title}</span>
                        <span className="font-mono text-[10px] font-bold uppercase text-amber-400">
                          {m.mode} · {m.status}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-slate-400 tabular-nums">
                        {m.participants
                          .map((p) => `${p.ign}: ${p.completedCount}/${m.targets.length}`)
                          .join(' vs ')}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {m.status === 'setup' && (
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() => handleStart(m.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" /> Start & Snapshot
                        </button>
                      )}
                      {m.status === 'active' && (
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() => handleRefresh(m.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Refresh Stats
                        </button>
                      )}
                      {(m.status === 'setup' || m.status === 'active') && (
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() => handleCancel(m.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-500/35 px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Square className="h-3 w-3" /> Cancel
                        </button>
                      )}
                    </div>
                  </div>

                  <CopyOverlayBar
                    label={
                      m.mode === 'race'
                        ? 'Shared 2-Player OBS URL (680×360)'
                        : 'Solo Marathon OBS URL (380×420)'
                    }
                    url={url}
                    onNotify={onNotify}
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// 2. LIVE DUEL STUDIO PANEL
// ============================================================================
export function DuelStudioPanel({ onNotify }: { onNotify: (msg: string) => void }) {
  const { firebaseUser, getIdToken } = useAuth();
  const [duels, setDuels] = useState<LiveDuelDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [title, setTitle] = useState('Friday 60m Kill Race');
  const [opponentQuery, setOpponentQuery] = useState('');
  const [metric, setMetric] = useState<'kills' | 'headshots' | 'mmr_gained' | 'avg_rating'>('kills');
  const [windowType, setWindowType] = useState<'timed' | 'match_count'>('timed');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [matchLimit, setMatchLimit] = useState(5);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const token = await getIdToken();
    setLoading(true);
    try {
      const res = await fetchLiveDuels(token);
      setDuels(res.duels);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) return;
    setCreating(true);
    try {
      await createLiveDuelApi(token, {
        title,
        opponentQuery,
        metric,
        windowType,
        durationMinutes,
        matchLimit,
      });
      setOpponentQuery('');
      onNotify('Live Duel created! Viewers can already wager points before you click Start Duel.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create Live Duel.');
    } finally {
      setCreating(false);
    }
  };

  const handleAction = async (id: number, action: 'start' | 'settle' | 'cancel') => {
    const token = await getIdToken();
    if (!token) return;
    setBusyId(id);
    try {
      if (action === 'start') {
        await startLiveDuelApi(token, id);
        onNotify('Live Duel started! Baselines locked and Tug-of-War overlay is live.');
      } else if (action === 'settle') {
        await settleLiveDuelApi(token, id);
        onNotify('Live Duel settled and winning viewer bets paid out!');
      } else {
        await cancelLiveDuelApi(token, id);
        onNotify('Live Duel cancelled and all viewer wagers refunded.');
      }
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Duel action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const myDuels = duels.filter((d) => !firebaseUser || d.creatorUid === firebaseUser.uid);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
        <div>
          <div className="flex items-center gap-2">
            <Swords className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              Streamer vs. Streamer / Viewer Live Duel
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Challenge any Critical Ops player or fellow streamer. Both players paste the same
            horizontal VS Tug-of-War OBS overlay URL while viewers bet community points live.
          </p>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Duel Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Opponent IGN or C-Ops User ID
            </label>
            <input
              type="text"
              value={opponentQuery}
              onChange={(e) => setOpponentQuery(e.target.value)}
              placeholder="e.g. RivalPlayer or 12345678"
              required
              className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Scoring Metric</label>
            <select
              value={metric}
              onChange={(e) =>
                setMetric(e.target.value as 'kills' | 'headshots' | 'mmr_gained' | 'avg_rating')
              }
              className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
            >
              <option value="kills">Most Kills</option>
              <option value="headshots">Most Headshots</option>
              <option value="mmr_gained">Most MMR Gained</option>
              <option value="avg_rating">Highest Avg C-Ops Rating</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Window Type</label>
              <select
                value={windowType}
                onChange={(e) =>
                  setWindowType(e.target.value === 'match_count' ? 'match_count' : 'timed')
                }
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white"
              >
                <option value="timed">Timed</option>
                <option value="match_count">Match Count</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                {windowType === 'timed' ? 'Minutes' : 'Matches'}
              </label>
              <input
                type="number"
                min={windowType === 'timed' ? 10 : 1}
                max={windowType === 'timed' ? 360 : 20}
                value={windowType === 'timed' ? durationMinutes : matchLimit}
                onChange={(e) => {
                  const v = Number(e.target.value) || 1;
                  if (windowType === 'timed') setDurationMinutes(v);
                  else setMatchLimit(v);
                }}
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white tabular-nums"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              <Swords className="h-3.5 w-3.5" />
              {creating ? 'Creating...' : 'Create Live Duel'}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-xl font-bold text-white">Your Live Duels</h3>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {myDuels.length === 0 ? (
          <p className="text-xs text-slate-400">No live duels created yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {myDuels.map((d) => {
              const url = `${window.location.origin}/overlay/duel/${d.slug}`;
              return (
                <div key={d.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-lg font-bold text-white">{d.title}</span>
                        <span className="font-mono text-[10px] font-bold uppercase text-amber-400">
                          {d.metric.replace(/_/g, ' ')} · {d.status}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-slate-300 tabular-nums">
                        {d.playerAIgn} ({d.scoreA}) vs {d.playerBIgn} ({d.scoreB}) · Pool{' '}
                        {d.totalPool.toLocaleString('en-US')} pts ({d.pctA}% vs {d.pctB}%)
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {d.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleAction(d.id, 'start')}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-emerald-400 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" /> Start Duel
                        </button>
                      )}
                      {d.status === 'active' && (
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleAction(d.id, 'settle')}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
                        >
                          <Trophy className="h-3.5 w-3.5" /> Settle & Payout
                        </button>
                      )}
                      {(d.status === 'pending' || d.status === 'active') && (
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleAction(d.id, 'cancel')}
                          className="inline-flex items-center gap-1 rounded-md border border-red-500/35 px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-500/10 cursor-pointer"
                        >
                          Cancel & Refund
                        </button>
                      )}
                    </div>
                  </div>
                  <CopyOverlayBar
                    label="Shared Tug-of-War OBS URL (700×190)"
                    url={url}
                    onNotify={onNotify}
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// 3. CHAT ROULETTE STUDIO PANEL
// ============================================================================
export function RouletteStudioPanel({
  streamerProfile,
  onNotify,
}: {
  streamerProfile: MyStreamerProfileResponse['profile'];
  onNotify: (msg: string) => void;
}) {
  const { getIdToken } = useAuth();
  const [options, setOptions] = useState<RouletteOptionDto[]>(DEFAULT_ROULETTE_OPTIONS);
  const [spinCostPoints, setSpinCostPoints] = useState(200);
  const [recentSpins, setRecentSpins] = useState<RouletteSpinDto[]>([]);
  const [saving, setSaving] = useState(false);
  const [spinning, setSpinning] = useState(false);

  const load = useCallback(async () => {
    if (!streamerProfile) return;
    try {
      const res = await fetchRouletteConfig(streamerProfile.id);
      setOptions(res.options);
      setSpinCostPoints(res.spinCostPoints);
      setRecentSpins(res.recentSpins);
    } catch {
      // ignore
    }
  }, [streamerProfile]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!streamerProfile) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 text-xs text-slate-400">
        Save your Streamer Profile first to configure Chat Roulette and generate your private OBS
        Roulette URL.
      </div>
    );
  }

  const rouletteUrl = `${window.location.origin}/overlay/roulette/${streamerProfile.id}?token=${encodeURIComponent(streamerProfile.overlayToken)}`;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) return;
    setSaving(true);
    try {
      const res = await saveRouletteConfigApi(token, { options, spinCostPoints });
      setOptions(res.options);
      onNotify('Chat Roulette loadout wheel saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save wheel.');
    } finally {
      setSaving(false);
    }
  };

  const handleSpinNow = async () => {
    const token = await getIdToken();
    if (!token) return;
    setSpinning(true);
    try {
      const res = await triggerRouletteSpinApi(token, streamerProfile.id);
      onNotify(`Spun Chat Roulette: "${res.spin.option.label}" — live on your OBS overlay!`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to trigger spin.');
    } finally {
      setSpinning(false);
    }
  };

  const handleResolve = async (spinId: number, status: 'passed' | 'failed' | 'dismissed') => {
    const token = await getIdToken();
    if (!token) return;
    try {
      await resolveRouletteSpinApi(token, spinId, status);
      onNotify(`Marked spin as ${status.toUpperCase()}.`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update spin.');
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Dices className="h-4 w-4 text-pink-400" />
              <h2 className="font-display text-2xl font-bold text-white">
                Chat Roulette Loadout Wheel + Auto-Proof
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Viewers spend community points on /live (or via !spin) to spin your loadout wheel.
              Auto-Proof verifies weapon kills, C-Ops Rating, or match win on your next archived
              match automatically.
            </p>
          </div>
          <button
            type="button"
            disabled={spinning}
            onClick={handleSpinNow}
            className="inline-flex items-center gap-1.5 rounded-md bg-pink-500 px-4 py-2 text-xs font-semibold text-white hover:bg-pink-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Dices className="h-4 w-4" />
            {spinning ? 'Spinning...' : 'Free Streamer Spin'}
          </button>
        </div>

        <CopyOverlayBar
          label="Private Chat Roulette OBS URL (440×200 · Hidden When Idle)"
          url={rouletteUrl}
          onNotify={onNotify}
        />

        <form onSubmit={handleSave} className="space-y-4">
          <div className="max-w-xs">
            <label className="block text-xs text-slate-400 mb-1">
              Viewer Spin Cost (Community Points)
            </label>
            <input
              type="number"
              min={10}
              max={50000}
              value={spinCostPoints}
              onChange={(e) => setSpinCostPoints(Math.max(10, Number(e.target.value) || 200))}
              className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white tabular-nums"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                Wheel Slices ({options.length}/12)
              </span>
              {options.length < 12 && (
                <button
                  type="button"
                  onClick={() =>
                    setOptions((prev) => [
                      ...prev,
                      {
                        id: `opt_${Date.now()}`,
                        label: 'Deagle Only (5+ Kills)',
                        verify_type: 'weapon_kills',
                        weapon: 'Deagle',
                        target: 5,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Slice
                </button>
              )}
            </div>

            {options.map((opt, idx) => (
              <div
                key={opt.id}
                className="grid grid-cols-1 gap-2 rounded-lg border border-white/[0.06] bg-[#0A0D12] p-2.5 sm:grid-cols-[1.5fr_140px_110px_80px_auto]"
              >
                <input
                  type="text"
                  value={opt.label}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((o, i) => (i === idx ? { ...o, label: e.target.value } : o))
                    )
                  }
                  placeholder="Challenge label"
                  className="h-9 rounded border border-white/10 bg-[#121720] px-2.5 text-xs text-white"
                />
                <select
                  value={opt.verify_type}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((o, i) =>
                        i === idx
                          ? {
                              ...o,
                              verify_type: e.target.value as RouletteOptionDto['verify_type'],
                            }
                          : o
                      )
                    )
                  }
                  className="h-9 rounded border border-white/10 bg-[#121720] px-2 text-xs text-white"
                >
                  <option value="weapon_kills">Auto: Weapon Kills</option>
                  <option value="min_rating">Auto: Min Rating</option>
                  <option value="win_match">Auto: Win Match</option>
                  <option value="manual">Manual Check</option>
                </select>
                <input
                  type="text"
                  disabled={opt.verify_type !== 'weapon_kills'}
                  value={opt.weapon ?? ''}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((o, i) => (i === idx ? { ...o, weapon: e.target.value } : o))
                    )
                  }
                  placeholder="Weapon"
                  className="h-9 rounded border border-white/10 bg-[#121720] px-2 text-xs text-white disabled:opacity-35"
                />
                <input
                  type="number"
                  step={opt.verify_type === 'min_rating' ? '0.05' : '1'}
                  disabled={opt.verify_type === 'win_match' || opt.verify_type === 'manual'}
                  value={opt.target ?? ''}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((o, i) => (i === idx ? { ...o, target: Number(e.target.value) } : o))
                    )
                  }
                  placeholder="Target"
                  className="h-9 rounded border border-white/10 bg-[#121720] px-2 font-mono text-xs text-white tabular-nums disabled:opacity-35"
                />
                <button
                  type="button"
                  disabled={options.length <= 2}
                  onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-2 text-slate-400 hover:text-red-400 disabled:opacity-30 cursor-pointer"
                  aria-label="Delete slice"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Roulette Wheel'}
          </button>
        </form>
      </section>

      {recentSpins.length > 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-3">
          <h3 className="font-display text-xl font-bold text-white">Recent Spins</h3>
          <div className="divide-y divide-white/[0.06]">
            {recentSpins.map((spin) => (
              <div key={spin.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-white">{spin.option.label}</p>
                  <p className="font-mono text-[11px] text-slate-400">
                    Triggered by {spin.triggeredByName} · Status:{' '}
                    <span className="uppercase text-amber-300">{spin.status}</span>
                  </p>
                </div>
                {spin.status === 'active' && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleResolve(spin.id, 'passed')}
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/40 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Pass
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolve(spin.id, 'failed')}
                      className="inline-flex items-center gap-1 rounded border border-red-500/40 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/15 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Fail
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolve(spin.id, 'dismissed')}
                      className="rounded border border-white/15 px-2.5 py-1 text-xs text-slate-300 hover:text-white cursor-pointer"
                    >
                      Hide
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ============================================================================
// 4. GAUNTLET & SESSION DEATH-TAX STUDIO PANEL
// ============================================================================
export function GauntletStudioPanel({ onNotify }: { onNotify: (msg: string) => void }) {
  const { getIdToken } = useAuth();
  const [gauntlets, setGauntlets] = useState<StreamGauntletDto[]>([]);
  const [gauntletType, setGauntletType] = useState<'win_streak' | 'rating_streak' | 'death_tax'>(
    'win_streak'
  );
  const [title, setTitle] = useState('5 Ranked Wins in a Row');
  const [targetCount, setTargetCount] = useState(5);
  const [minRating, setMinRating] = useState(1.15);
  const [taxLabel, setTaxLabel] = useState('Push-ups');
  const [taxPerDeath, setTaxPerDeath] = useState(2);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    try {
      const res = await fetchMyGauntlets(token);
      setGauntlets(res.gauntlets);
    } catch {
      // ignore
    }
  }, [getIdToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleTypeChange = (next: 'win_streak' | 'rating_streak' | 'death_tax') => {
    setGauntletType(next);
    if (next === 'win_streak') setTitle('5 Ranked Wins in a Row');
    else if (next === 'rating_streak') setTitle('5 Straight 1.15+ Rating Matches');
    else setTitle('1 Death = 2 Push-ups');
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) return;
    setCreating(true);
    try {
      await createGauntletApi(token, {
        gauntletType,
        title,
        targetCount,
        minRating,
        taxLabel,
        taxPerDeath,
      });
      onNotify('Gauntlet / Death-Tax tracker started! Updates automatically on every ranked match.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to start gauntlet.');
    } finally {
      setCreating(false);
    }
  };

  const handleEnd = async (id: number) => {
    const token = await getIdToken();
    if (!token) return;
    try {
      await endGauntletApi(token, id);
      onNotify('Gauntlet ended.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to end gauntlet.');
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              High-Stakes Gauntlet & Session Death-Tax
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Track win-or-reset streaks, consecutive high-rating runs, or session death punishments
            (1 death = 2 push-ups / ₹50 giveaway) directly from archived ranked matches.
          </p>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Challenge Type</label>
            <select
              value={gauntletType}
              onChange={(e) =>
                handleTypeChange(e.target.value as 'win_streak' | 'rating_streak' | 'death_tax')
              }
              className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
            >
              <option value="win_streak">Win-or-Reset Streak</option>
              <option value="rating_streak">Consecutive C-Ops Rating Streak</option>
              <option value="death_tax">Session Death-Tax Counter</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Overlay Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
            />
          </div>

          {gauntletType === 'death_tax' ? (
            <>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Tax Unit Label</label>
                <input
                  type="text"
                  value={taxLabel}
                  onChange={(e) => setTaxLabel(e.target.value)}
                  placeholder="Push-ups, ₹, Credits..."
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Tax Per Death</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={taxPerDeath}
                  onChange={(e) => setTaxPerDeath(Math.max(1, Number(e.target.value) || 1))}
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white tabular-nums"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Target Streak Length</label>
                <input
                  type="number"
                  min={2}
                  max={25}
                  value={targetCount}
                  onChange={(e) => setTargetCount(Math.max(2, Number(e.target.value) || 5))}
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white tabular-nums"
                />
              </div>
              {gauntletType === 'rating_streak' && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Minimum C-Ops Rating</label>
                  <input
                    type="number"
                    step="0.05"
                    min={0.5}
                    max={3}
                    value={minRating}
                    onChange={(e) => setMinRating(Number(e.target.value) || 1.15)}
                    className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white tabular-nums"
                  />
                </div>
              )}
            </>
          )}

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              {gauntletType === 'death_tax' ? (
                <Skull className="h-3.5 w-3.5" />
              ) : (
                <Flame className="h-3.5 w-3.5" />
              )}
              {creating ? 'Starting...' : 'Start Tracker'}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
        <h3 className="font-display text-xl font-bold text-white">Active & Recent Trackers</h3>
        {gauntlets.length === 0 ? (
          <p className="text-xs text-slate-400">No gauntlets or death-tax sessions created yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {gauntlets.map((g) => {
              const url = `${window.location.origin}/overlay/gauntlet/${g.slug}`;
              return (
                <div key={g.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-lg font-bold text-white">{g.title}</span>
                        <span className="font-mono text-[10px] font-bold uppercase text-amber-400">
                          {g.gauntletType.replace(/_/g, ' ')} · {g.status}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-slate-300 tabular-nums">
                        {g.gauntletType === 'death_tax'
                          ? `Deaths: ${g.sessionDeaths} · Debt: ${(g.sessionDeaths * g.taxPerDeath).toLocaleString('en-US')} ${g.taxLabel}`
                          : `Progress: ${g.currentProgress}/${g.targetCount} · Resets: ${g.resetCount}`}
                      </p>
                    </div>
                    {g.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => handleEnd(g.id)}
                        className="rounded-md border border-red-500/35 px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-500/10 cursor-pointer"
                      >
                        End Session
                      </button>
                    )}
                  </div>
                  <CopyOverlayBar
                    label="Gauntlet / Death-Tax OBS URL (440×170)"
                    url={url}
                    onNotify={onNotify}
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// 6. HYPE METER STUDIO PANEL
// ============================================================================
export function HypeStudioPanel({
  streamerProfile,
  onNotify,
}: {
  streamerProfile: MyStreamerProfileResponse['profile'];
  onNotify: (msg: string) => void;
}) {
  const { getIdToken } = useAuth();
  const [threshold, setThreshold] = useState(100);
  const [unlockChallengeText, setUnlockChallengeText] = useState(
    'Chat Unlocked: Deagle Only Next Round!'
  );
  const [liveState, setLiveState] = useState<HypeOverlayStateDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    const token = await getIdToken();
    if (!token || !streamerProfile) return;
    try {
      const res = await fetchStudioHype(token);
      setThreshold(res.config.threshold);
      setUnlockChallengeText(res.config.unlockChallengeText);
      setLiveState(res.state);
    } catch {
      // ignore
    }
  }, [getIdToken, streamerProfile]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!streamerProfile) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 text-xs text-slate-400">
        Save your Streamer Profile first to enable your Live Chat Hype Meter overlay.
      </div>
    );
  }

  const hypeUrl = `${window.location.origin}/overlay/hype/${streamerProfile.id}?token=${encodeURIComponent(streamerProfile.overlayToken)}`;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) return;
    setSaving(true);
    try {
      await saveStudioHypeApi(token, { threshold, unlockChallengeText });
      onNotify('Hype Meter threshold and unlock challenge saved.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save Hype Meter settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestBoost = async () => {
    const token = await getIdToken();
    if (!token) return;
    setTesting(true);
    try {
      const res = await triggerStudioHypeTestApi(token, 40);
      const nextPct = Math.min(100, Math.round((res.currentScore / Math.max(1, res.threshold)) * 100));
      onNotify(`Injected +40 Hype! Meter is now at ${nextPct}%.`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to boost hype.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">Live Chat Hype Meter</h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Rolling 60-second hype bar powered automatically by !hype / !clutch / !gg commands,
            prediction & duel bets, Points Shop redemptions, and Chat Roulette spins.
          </p>
        </div>

        <button
          type="button"
          disabled={testing}
          onClick={handleTestBoost}
          className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <Flame className="h-3.5 w-3.5" />
          {testing ? 'Boosting...' : 'Test +40 Hype'}
        </button>
      </div>

      {liveState && (
        <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-slate-300">Current 60s Rolling Hype</span>
            <span className="font-bold text-amber-400">
              {liveState.percent}% ({liveState.currentScore}/{liveState.threshold})
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
              style={{ width: `${Math.min(100, liveState.percent)}%` }}
            />
          </div>
        </div>
      )}

      <CopyOverlayBar
        label="Private Hype Meter OBS URL (420×140 · Transparent)"
        url={hypeUrl}
        onNotify={onNotify}
      />

      <form onSubmit={handleSave} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label className="block text-xs text-slate-400 mb-1">100% Hype Threshold</label>
          <input
            type="number"
            min={20}
            max={2000}
            value={threshold}
            onChange={(e) => setThreshold(Math.max(20, Number(e.target.value) || 100))}
            className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white tabular-nums"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs text-slate-400 mb-1">
            100% Burst Unlock Challenge Text
          </label>
          <input
            type="text"
            value={unlockChallengeText}
            onChange={(e) => setUnlockChallengeText(e.target.value)}
            required
            className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Hype Meter Settings'}
          </button>
        </div>
      </form>
    </section>
  );
}

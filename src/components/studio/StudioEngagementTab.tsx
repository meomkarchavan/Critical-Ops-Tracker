import {
  CheckCircle2,
  Coins,
  Flame,
  MessageSquare,
  Plus,
  RotateCcw,
  ShoppingBag,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import { formatNumber } from '../../lib/constants';
import {
  createChallengeApi,
  createPrediction,
  createShopItemApi,
  deleteShopItemApi,
  fetchChallenges,
  fetchStudioShop,
  resolvePrediction,
  resolveShopRedemptionApi,
  runBotCommand,
  settleChallengeApi,
  updateShopItemApi,
  type PublicShopItem,
  type ShopRedemptionItem,
  type StreamerChallengeDetail,
} from '../../lib/hubApi';
import type { StudioOutletContext } from './StudioLayout';
import { BotSetupPanel } from './BotSetupPanel';

const BOT_QUICK_CMDS = [
  '!top',
  '!rank',
  '!stats',
  '!weapon',
  '!lastmatch',
  '!session',
  '!queue',
  '!shop',
  '!challenge',
  '!marathon',
  '!duel',
  '!spin',
  '!deathcount',
  '!hype',
];

const SHOP_ITEM_TYPES = [
  { value: 'priority_queue', label: 'Priority Queue Pass (+10 priority)' },
  { value: 'map_pick', label: 'Map Pick' },
  { value: 'weapon_challenge', label: 'Weapon Challenge' },
  { value: 'custom', label: 'Custom Reward' },
];

const CHALLENGE_METRICS = [
  { value: 'avg_rating', label: 'Avg C-Ops Rating' },
  { value: 'max_kills', label: 'Best Single-Match Kills' },
  { value: 'avg_adr', label: 'Avg ADR (Damage/Round)' },
  { value: 'mmr_gained', label: 'Net MMR Gained' },
];

function formatChallengeMetric(metric: string, val: number | null): string {
  if (val == null) return '—';
  if (metric === 'avg_rating') return val.toFixed(2);
  if (metric === 'avg_adr') return `${val.toFixed(1)} ADR`;
  if (metric === 'mmr_gained') return `${val >= 0 ? '+' : ''}${Math.round(val)} MMR`;
  return `${Math.round(val)} kills`;
}

export function StudioEngagementTab() {
  const { selectedPlayerId, streamerProfile, predsFeed, reloadPredictions, onNotify } =
    useOutletContext<StudioOutletContext>();
  const { firebaseUser, getIdToken, refreshAccount } = useAuth();

  // Predictions state
  const [predTitle, setPredTitle] = useState('Will we win the next Ranked Defuse match?');
  const [predCreating, setPredCreating] = useState(false);
  const [resolvingId, setResolvingId] = useState<number | null>(null);

  // Points Shop state
  const [shopItems, setShopItems] = useState<
    Array<Omit<PublicShopItem, 'streamerName' | 'streamerCopsUserId'>>
  >([]);
  const [redemptions, setRedemptions] = useState<ShopRedemptionItem[]>([]);
  const [shopLoading, setShopLoading] = useState(false);
  const [itemTitle, setItemTitle] = useState('Priority Queue Pass');
  const [itemDesc, setItemDesc] = useState('Jump +10 priority slots in the next viewer lobby.');
  const [itemType, setItemType] = useState('priority_queue');
  const [itemCost, setItemCost] = useState(500);
  const [itemCooldown, setItemCooldown] = useState(30);
  const [itemMaxPerStream, setItemMaxPerStream] = useState('');
  const [itemCreating, setItemCreating] = useState(false);
  const [shopBusyId, setShopBusyId] = useState<number | null>(null);

  // Challenges state
  const [myChallenges, setMyChallenges] = useState<StreamerChallengeDetail[]>([]);
  const [challengesLoading, setChallengesLoading] = useState(false);
  const [chTitle, setChTitle] = useState('Beat My Weekly C-Ops Rating');
  const [chDesc, setChDesc] = useState(
    'Play at least 3 ranked matches this week and finish above my average C-Ops Rating.'
  );
  const [chMetric, setChMetric] = useState('avg_rating');
  const [chMinMatches, setChMinMatches] = useState(3);
  const [chRewardPoints, setChRewardPoints] = useState(500);
  const [chDurationDays, setChDurationDays] = useState(7);
  const [chCreating, setChCreating] = useState(false);
  const [settlingId, setSettlingId] = useState<number | null>(null);

  // Bot Tester state
  const [botInput, setBotInput] = useState('!top');
  const [botScope, setBotScope] = useState<'ranked' | 'all'>('ranked');
  const [botLoading, setBotLoading] = useState(false);
  const [botHistory, setBotHistory] = useState<
    Array<{ cmd: string; scope: 'ranked' | 'all'; reply: string }>
  >([]);

  const myPredictions = (predsFeed?.predictions ?? []).filter(
    (p) => firebaseUser && p.ownerUid === firebaseUser.uid
  );

  const loadStudioShop = useCallback(async () => {
    if (!firebaseUser || !streamerProfile) {
      setShopItems([]);
      setRedemptions([]);
      return;
    }
    setShopLoading(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetchStudioShop(token);
      setShopItems(res.items);
      setRedemptions(res.redemptions);
    } catch {
      // Non-fatal
    } finally {
      setShopLoading(false);
    }
  }, [firebaseUser, streamerProfile, getIdToken]);

  const loadMyChallenges = useCallback(async () => {
    if (!firebaseUser || !streamerProfile) {
      setMyChallenges([]);
      return;
    }
    setChallengesLoading(true);
    try {
      const token = await getIdToken();
      const res = await fetchChallenges(token);
      setMyChallenges(res.challenges.filter((c) => c.streamerId === streamerProfile.id));
    } catch {
      // Non-fatal
    } finally {
      setChallengesLoading(false);
    }
  }, [firebaseUser, streamerProfile, getIdToken]);

  useEffect(() => {
    loadStudioShop();
    loadMyChallenges();
  }, [loadStudioShop, loadMyChallenges]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !selectedPlayerId || !predTitle.trim()) return;
    setPredCreating(true);
    try {
      await createPrediction(token, {
        copsUserId: Number(selectedPlayerId),
        title: predTitle.trim(),
      });
      await reloadPredictions();
      onNotify('Prediction opened — viewers can now bet on /live and /community/predictions.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create prediction.');
    } finally {
      setPredCreating(false);
    }
  };

  const handleResolve = async (predictionId: number, outcome: 'win' | 'loss') => {
    const token = await getIdToken();
    if (!token) return;
    setResolvingId(predictionId);
    try {
      await resolvePrediction(token, predictionId, outcome);
      await Promise.all([reloadPredictions(), refreshAccount()]);
      onNotify(`Prediction resolved as ${outcome.toUpperCase()} and points distributed.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to resolve prediction.');
    } finally {
      setResolvingId(null);
    }
  };

  const handleCreateShopItem = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !itemTitle.trim()) return;
    setItemCreating(true);
    try {
      const parsedMax = itemMaxPerStream.trim() ? Number(itemMaxPerStream.trim()) : null;
      await createShopItemApi(token, {
        title: itemTitle.trim(),
        description: itemDesc.trim(),
        itemType,
        costPoints: Math.max(10, Math.round(itemCost)),
        cooldownMinutes: Math.max(0, Math.round(itemCooldown)),
        maxPerStream: parsedMax && Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : null,
      });
      await loadStudioShop();
      onNotify('Shop reward published!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create shop reward.');
    } finally {
      setItemCreating(false);
    }
  };

  const handleToggleShopItem = async (itemId: number, currentActive: boolean) => {
    const token = await getIdToken();
    if (!token) return;
    setShopBusyId(itemId);
    try {
      await updateShopItemApi(token, itemId, { isActive: !currentActive });
      await loadStudioShop();
      onNotify(currentActive ? 'Shop reward paused.' : 'Shop reward activated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update reward.');
    } finally {
      setShopBusyId(null);
    }
  };

  const handleDeleteShopItem = async (itemId: number) => {
    const token = await getIdToken();
    if (!token) return;
    setShopBusyId(itemId);
    try {
      await deleteShopItemApi(token, itemId);
      await loadStudioShop();
      onNotify('Shop reward deleted.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete reward.');
    } finally {
      setShopBusyId(null);
    }
  };

  const handleResolveRedemption = async (redemptionId: number, action: 'fulfilled' | 'refunded') => {
    const token = await getIdToken();
    if (!token) return;
    setShopBusyId(redemptionId);
    try {
      await resolveShopRedemptionApi(token, redemptionId, action);
      await Promise.all([loadStudioShop(), refreshAccount()]);
      onNotify(
        action === 'fulfilled'
          ? 'Redemption marked fulfilled.'
          : 'Redemption refunded and points returned to viewer.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update redemption.');
    } finally {
      setShopBusyId(null);
    }
  };

  const handleCreateChallenge = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !chTitle.trim()) return;
    setChCreating(true);
    try {
      await createChallengeApi(token, {
        title: chTitle.trim(),
        description: chDesc.trim(),
        metric: chMetric,
        minMatches: Math.max(1, Math.round(chMinMatches)),
        rewardPoints: Math.max(50, Math.round(chRewardPoints)),
        durationDays: Math.max(1, Math.min(30, Math.round(chDurationDays))),
      });
      await loadMyChallenges();
      onNotify('Beat the Streamer challenge launched! Zero extra API calls required.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create challenge.');
    } finally {
      setChCreating(false);
    }
  };

  const handleSettleChallenge = async (challengeId: number) => {
    const token = await getIdToken();
    if (!token) return;
    setSettlingId(challengeId);
    try {
      await settleChallengeApi(token, challengeId);
      await Promise.all([loadMyChallenges(), refreshAccount()]);
      onNotify('Challenge settled and reward points paid out to winners!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to settle challenge.');
    } finally {
      setSettlingId(null);
    }
  };

  const handleRunBot = async (cmdOverride?: string) => {
    const cmd = (cmdOverride ?? botInput).trim();
    if (!cmd) return;
    setBotLoading(true);
    try {
      const token = firebaseUser ? await getIdToken() : null;
      const res = await runBotCommand(cmd, botScope, token);
      setBotHistory((prev) => [{ cmd, scope: botScope, reply: res.reply }, ...prev].slice(0, 6));
    } catch (err) {
      setBotHistory((prev) => [
        { cmd, scope: botScope, reply: err instanceof Error ? err.message : 'Command error' },
        ...prev,
      ]);
    } finally {
      setBotLoading(false);
    }
  };

  const pendingRedemptions = redemptions.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Points Shop & Pending Redemptions */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              Points Shop &amp; Priority Queue Pass
            </h2>
          </div>
          <Link
            to="/community/shop"
            className="text-xs font-semibold text-amber-400 hover:underline whitespace-nowrap"
          >
            Open Viewer Points Shop →
          </Link>
        </div>

        <p className="text-xs text-slate-400">
          Let viewers spend earned virtual points on Priority Queue Passes (automatic +10 priority
          boost), Map Picks, Weapon Challenges, or custom rewards. Every redemption triggers your
          OBS Alert Widget automatically.
        </p>

        {!streamerProfile ? (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-4 text-xs text-amber-200">
            Create and save your{' '}
            <Link to="/studio/profile" className="font-semibold underline hover:text-white">
              Streamer Profile
            </Link>{' '}
            first to unlock your Points Shop and Beat the Streamer Challenges.
          </div>
        ) : (
          <>
            <form
              onSubmit={handleCreateShopItem}
              className="grid grid-cols-1 gap-3 rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 sm:grid-cols-2 lg:grid-cols-6"
            >
              <div className="sm:col-span-2 lg:col-span-3 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Reward Title</label>
                <input
                  type="text"
                  maxLength={80}
                  value={itemTitle}
                  onChange={(e) => setItemTitle(e.target.value)}
                  placeholder="e.g. Priority Queue Pass"
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Reward Type</label>
                <select
                  value={itemType}
                  onChange={(e) => setItemType(e.target.value)}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  {SHOP_ITEM_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-6 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Description</label>
                <input
                  type="text"
                  maxLength={200}
                  value={itemDesc}
                  onChange={(e) => setItemDesc(e.target.value)}
                  placeholder="Short instructions for viewers..."
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Cost (Points)</label>
                <input
                  type="number"
                  min={10}
                  max={1000000}
                  value={itemCost}
                  onChange={(e) => setItemCost(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none tabular-nums"
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Cooldown (Min)</label>
                <input
                  type="number"
                  min={0}
                  max={1440}
                  value={itemCooldown}
                  onChange={(e) => setItemCooldown(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none tabular-nums"
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">
                  Max / Stream (optional)
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={itemMaxPerStream}
                  onChange={(e) => setItemMaxPerStream(e.target.value)}
                  placeholder="Unlimited"
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none tabular-nums"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
                <button
                  type="submit"
                  disabled={itemCreating || !itemTitle.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-amber-500 px-4 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {itemCreating ? 'Saving...' : 'Add Shop Reward'}
                </button>
              </div>
            </form>

            {/* Active Rewards List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Your Shop Catalog ({shopItems.length})
                </h3>
                {shopLoading && <span className="text-[11px] text-slate-500">Refreshing...</span>}
              </div>

              {shopItems.length === 0 ? (
                <p className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-xs text-slate-500">
                  No rewards created yet. Add a Priority Queue Pass or Map Pick above to get
                  started.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#0A0D12]">
                  {shopItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-white">{item.title}</span>
                          {item.itemType === 'priority_queue' && (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                              <Zap className="h-2.5 w-2.5" />
                              +10 Queue Boost
                            </span>
                          )}
                          <span
                            className={`font-mono text-[10px] uppercase ${
                              item.isActive ? 'text-emerald-400' : 'text-slate-500'
                            }`}
                          >
                            {item.isActive ? 'ACTIVE' : 'PAUSED'}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatNumber(item.costPoints)} pts · {item.cooldownMinutes}m cooldown
                          {item.maxPerStream ? ` · max ${item.maxPerStream}/stream` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={shopBusyId === item.id}
                          onClick={() => handleToggleShopItem(item.id, item.isActive)}
                          className="rounded border border-white/15 bg-[#121720] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-amber-500/40 cursor-pointer"
                        >
                          {item.isActive ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          disabled={shopBusyId === item.id}
                          onClick={() => handleDeleteShopItem(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="rounded border border-red-500/30 p-1.5 text-red-400 hover:bg-red-500/15 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pending & Recent Redemptions Queue */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Redemptions Queue ({pendingRedemptions.length} pending)
                </h3>
              </div>

              {redemptions.length === 0 ? (
                <p className="text-xs text-slate-500">No viewer redemptions yet.</p>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#0A0D12]">
                  {redemptions.slice(0, 12).map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-white">{r.itemTitle}</span>
                          <span className="font-mono text-[11px] text-amber-400 tabular-nums">
                            {formatNumber(r.costPaid)} pts
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                              r.status === 'pending'
                                ? 'bg-amber-500/15 text-amber-300'
                                : r.status === 'fulfilled'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-slate-700/60 text-slate-400'
                            }`}
                          >
                            {r.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Buyer:{' '}
                          <span className="font-medium text-slate-200">
                            {r.buyerIgn || r.buyerUid?.slice(0, 8) || 'Viewer'}
                          </span>
                          {r.note ? ` · Note: "${r.note}"` : ''}
                        </p>
                      </div>

                      {r.status === 'pending' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={shopBusyId === r.id}
                            onClick={() => handleResolveRedemption(r.id, 'fulfilled')}
                            className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Fulfill
                          </button>
                          <button
                            type="button"
                            disabled={shopBusyId === r.id}
                            onClick={() => handleResolveRedemption(r.id, 'refunded')}
                            className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Refund
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* Beat the Streamer Challenges */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              Beat the Streamer Challenges
            </h2>
          </div>
          <Link
            to="/community/challenges"
            className="text-xs font-semibold text-amber-400 hover:underline whitespace-nowrap"
          >
            Open Viewer Challenges Arena →
          </Link>
        </div>

        <p className="text-xs text-slate-400">
          Launch weekly stat challenges scored 100% from archived PostgreSQL matches. Once a
          challenge ends, settle it in one click to pay reward points to every qualified viewer who
          beat your benchmark.
        </p>

        {!streamerProfile ? (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-4 text-xs text-amber-200">
            Enable Streamer Mode in{' '}
            <Link to="/studio/profile" className="font-semibold underline hover:text-white">
              Streamer Profile
            </Link>{' '}
            to host Beat the Streamer challenges.
          </div>
        ) : (
          <>
            <form
              onSubmit={handleCreateChallenge}
              className="grid grid-cols-1 gap-3 rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 sm:grid-cols-2 lg:grid-cols-8"
            >
              <div className="sm:col-span-2 lg:col-span-4 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Challenge Title</label>
                <input
                  type="text"
                  maxLength={100}
                  value={chTitle}
                  onChange={(e) => setChTitle(e.target.value)}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Scoring Metric</label>
                <select
                  value={chMetric}
                  onChange={(e) => setChMetric(e.target.value)}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  {CHALLENGE_METRICS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-8 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Description</label>
                <input
                  type="text"
                  maxLength={240}
                  value={chDesc}
                  onChange={(e) => setChDesc(e.target.value)}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Min Matches</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={chMinMatches}
                  onChange={(e) => setChMinMatches(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none tabular-nums"
                />
              </div>

              <div className="lg:col-span-3 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">
                  Reward per Winner (pts)
                </label>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={chRewardPoints}
                  onChange={(e) => setChRewardPoints(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none tabular-nums"
                />
              </div>

              <div className="lg:col-span-3 space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Duration (Days)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={chDurationDays}
                  onChange={(e) => setChDurationDays(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none tabular-nums"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-8 flex justify-end">
                <button
                  type="submit"
                  disabled={chCreating || !chTitle.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-amber-500 px-4 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Flame className="h-3.5 w-3.5" />
                  {chCreating ? 'Launching...' : 'Launch Weekly Challenge'}
                </button>
              </div>
            </form>

            {challengesLoading ? (
              <p className="text-xs text-slate-500">Loading your challenges...</p>
            ) : myChallenges.length === 0 ? (
              <p className="text-xs text-slate-500">You have not hosted any challenges yet.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#0A0D12]">
                {myChallenges.map((c) => {
                  const hasEnded = Date.now() >= new Date(c.endsAt).getTime();
                  const winnersCount = c.leaderboard.filter((r) => r.beatingStreamer).length;
                  return (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-white">{c.title}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                              c.status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-slate-700/60 text-slate-300'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                          Benchmark: {formatChallengeMetric(c.metric, c.streamerBenchmark)} ·{' '}
                          {c.participantCount} joined · {winnersCount} beating you ·{' '}
                          {formatNumber(c.rewardPoints)} pts reward · Ends{' '}
                          {new Date(c.endsAt).toLocaleDateString()}
                        </p>
                      </div>

                      {c.status === 'active' && (
                        <button
                          type="button"
                          disabled={!hasEnded || settlingId === c.id}
                          onClick={() => handleSettleChallenge(c.id)}
                          title={
                            hasEnded
                              ? 'Settle challenge and distribute reward points'
                              : 'Available once the challenge end time passes'
                          }
                          className="inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          <Coins className="h-3.5 w-3.5" />
                          {settlingId === c.id
                            ? 'Settling...'
                            : hasEnded
                              ? 'Settle & Pay Out'
                              : 'Active (Ends Later)'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

      {/* Creator Prediction Controls */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              Creator Prediction Controls
            </h2>
          </div>
          <Link
            to="/community/predictions"
            className="text-xs font-semibold text-amber-400 hover:underline whitespace-nowrap"
          >
            Open Viewer Predictions Arena →
          </Link>
        </div>
        <p className="text-xs text-slate-400">
          Open a match prediction before queuing. Viewers wager virtual points directly in your
          /live sidebar or Community Predictions Arena.
        </p>

        <form onSubmit={handleCreate} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            maxLength={120}
            value={predTitle}
            onChange={(e) => setPredTitle(e.target.value)}
            placeholder="Will we win the next ranked match?"
            className="h-10 flex-1 rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={predCreating || !selectedPlayerId || !predTitle.trim()}
            className="h-10 rounded-md bg-amber-500 px-4 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {predCreating ? 'Opening...' : 'Open Prediction'}
          </button>
        </form>

        {myPredictions.length === 0 ? (
          <p className="py-4 text-xs text-slate-500">You have no hosted predictions yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {myPredictions.map((pred) => {
              const totalPool = pred.winPool + pred.lossPool;
              return (
                <div
                  key={pred.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{pred.title}</p>
                    <p className="font-mono text-xs text-slate-400 tabular-nums">
                      {pred.totalBettors} bets · {formatNumber(totalPool)} pts ·{' '}
                      {pred.status === 'open' ? 'OPEN' : `RESOLVED (${pred.outcome?.toUpperCase()})`}
                    </p>
                  </div>
                  {pred.status === 'open' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={resolvingId === pred.id}
                        onClick={() => handleResolve(pred.id, 'win')}
                        className="rounded border border-emerald-500/40 px-3 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                      >
                        Resolve WIN
                      </button>
                      <button
                        type="button"
                        disabled={resolvingId === pred.id}
                        onClick={() => handleResolve(pred.id, 'loss')}
                        className="rounded border border-red-500/40 px-3 py-1 text-xs font-semibold text-red-300 hover:bg-red-500/15 cursor-pointer"
                      >
                        Resolve LOSS
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Stream-Safe Nightbot / StreamElements / BotRix Setup */}
      <BotSetupPanel
        streamerProfile={streamerProfile}
        botScope={botScope}
        onNotify={onNotify}
      />

      {/* Interactive Chat Bot Command Tester */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-sky-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              Twitch / YouTube / Discord Chat Bot Tester
            </h2>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0A0D12] p-1">
            <button
              type="button"
              onClick={() => setBotScope('ranked')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                botScope === 'ranked'
                  ? 'bg-amber-500 text-[#0A0D12]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Ranked Only
            </button>
            <button
              type="button"
              onClick={() => setBotScope('all')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                botScope === 'all'
                  ? 'bg-amber-500 text-[#0A0D12]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Include Casual
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Served strictly from PostgreSQL &amp; cache (`POST /api/bot/command`) so active stream
          chats never burn Critical Ops API quota. Supports `!shop` and `!challenge` alongside stat
          commands.
        </p>

        <div className="flex flex-wrap gap-1.5">
          {BOT_QUICK_CMDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => {
                setBotInput(cmd);
                handleRunBot(cmd);
              }}
              className="rounded border border-white/10 bg-[#0A0D12] px-2.5 py-1 font-mono text-xs text-slate-300 hover:border-amber-500/40 hover:text-amber-300 cursor-pointer"
            >
              {cmd}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleRunBot();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={botInput}
            onChange={(e) => setBotInput(e.target.value)}
            placeholder="!rank PlayerName"
            className="h-10 flex-1 rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={botLoading || !botInput.trim()}
            className="h-10 rounded-md bg-amber-500 px-4 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {botLoading ? 'Running...' : 'Test Command'}
          </button>
        </form>

        {botHistory.length > 0 && (
          <div className="space-y-2 rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 font-mono text-xs">
            {botHistory.map((item, idx) => (
              <div key={idx} className="space-y-0.5">
                <p className="text-amber-400">
                  &gt; {item.cmd} <span className="text-slate-500">({item.scope})</span>
                </p>
                <p className="text-slate-200">{item.reply}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

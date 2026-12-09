import {
  Coins,
  Flame,
  MessageSquare,
  Plus,
  ShoppingBag,
  Trash2,
  Trophy,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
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
  settleChallengeApi,
  type PublicShopItem,
  type StreamerChallengeDetail,
} from '../../lib/hubApi';
import { PebbleCard } from '../ui/PebbleCard';
import { SkeletonBlock } from '../ui/SkeletonBlock';
import { SpecRow } from '../ui/SpecRow';
import { StatusPill } from '../ui/StatusPill';
import { BotSetupPanel } from './BotSetupPanel';
import type { StudioOutletContext } from './StudioLayout';

export function StudioEngagementTab() {
  const { streamerProfile, predsFeed, onNotify, reloadPredictions, selectedPlayerId } =
    useOutletContext<StudioOutletContext>();
  const { getIdToken } = useAuth();

  const [shopItems, setShopItems] = useState<Array<Omit<PublicShopItem, 'streamerCopsUserId' | 'streamerName'>>>([]);
  const [challenges, setChallenges] = useState<StreamerChallengeDetail[]>([]);
  const [loading, setLoading] = useState(true);

  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemCost, setNewItemCost] = useState('250');

  const [newChallengeTitle, setNewChallengeTitle] = useState('');
  const [newChallengeTarget, setNewChallengeTarget] = useState('10');

  const [predQuestion, setPredQuestion] = useState('');

  const copsUserId = typeof selectedPlayerId === 'number' ? selectedPlayerId : (streamerProfile?.copsUserId ?? 0);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getIdToken();
      const [shopRes, chalRes] = await Promise.all([
        token ? fetchStudioShop(token).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
        fetchChallenges(copsUserId ? String(copsUserId) : undefined).catch(() => ({ challenges: [] })),
      ]);
      setShopItems(shopRes.items ?? []);
      setChallenges(chalRes.challenges ?? []);
    } finally {
      setLoading(false);
    }
  }, [copsUserId, getIdToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateShopItem = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !newItemTitle.trim()) return;
    try {
      await createShopItemApi(token, {
        title: newItemTitle.trim(),
        costPoints: Math.max(10, Number(newItemCost) || 250),
        itemType: 'custom',
      });
      setNewItemTitle('');
      onNotify('Shop item created.');
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create item.');
    }
  };

  const handleDeleteShopItem = async (itemId: number) => {
    const token = await getIdToken();
    if (!token) return;
    try {
      await deleteShopItemApi(token, itemId);
      onNotify('Shop item removed.');
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete item.');
    }
  };

  const handleCreateChallenge = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !newChallengeTitle.trim()) return;
    try {
      await createChallengeApi(token, {
        title: newChallengeTitle.trim(),
        metric: 'kills',
        minMatches: Math.max(1, Number(newChallengeTarget) || 10),
        rewardPoints: 500,
      });
      setNewChallengeTitle('');
      onNotify('Challenge created.');
      await loadData();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to create challenge.'
      );
    }
  };

  const handleSettleChallenge = async (id: number) => {
    const token = await getIdToken();
    if (!token) return;
    try {
      await settleChallengeApi(token, id);
      onNotify('Challenge settled.');
      await loadData();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to settle challenge.'
      );
    }
  };

  const handleCreatePrediction = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !predQuestion.trim() || !copsUserId) return;
    try {
      await createPrediction(token, {
        copsUserId,
        title: predQuestion.trim(),
      });
      setPredQuestion('');
      onNotify('Prediction opened.');
      await reloadPredictions();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to create prediction.'
      );
    }
  };

  const handleResolvePrediction = async (
    predictionId: number,
    outcome: 'win' | 'loss'
  ) => {
    const token = await getIdToken();
    if (!token) return;
    try {
      await resolvePrediction(token, predictionId, outcome);
      onNotify('Prediction resolved.');
      await reloadPredictions();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to resolve prediction.'
      );
    }
  };

  const predictions = predsFeed?.predictions ?? [];

  return (
    <div className="space-y-4">
      {/* Bot Setup Panel */}
      <BotSetupPanel
        streamerProfile={streamerProfile}
        botScope="all"
        onNotify={onNotify}
      />

      {/* Points Shop */}
      <PebbleCard className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-inset text-ink">
              <ShoppingBag className="size-4" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-[14px] font-medium text-ink">Points Shop</h2>
              <p className="text-[11px] text-ink-2">
                Viewer rewards redeemed with channel points
              </p>
            </div>
          </div>
          <StatusPill variant="neutral">{shopItems.length} items</StatusPill>
        </div>

        <form
          onSubmit={handleCreateShopItem}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={newItemTitle}
            onChange={(e) => setNewItemTitle(e.target.value)}
            placeholder="Reward title (e.g. Map Pick)"
            aria-label="Reward title"
            className="h-9 min-w-[180px] flex-1 rounded-full bg-inset px-3 text-[12px] text-ink placeholder:text-ink-2 focus:outline-2 focus:outline-accent"
          />
          <input
            type="number"
            value={newItemCost}
            onChange={(e) => setNewItemCost(e.target.value)}
            placeholder="Cost"
            aria-label="Reward cost"
            className="h-9 w-24 rounded-full bg-inset px-3 font-mono text-[12px] text-ink focus:outline-2 focus:outline-accent"
          />
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-accent-btn px-4 text-[12px] font-medium text-accent-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
          >
            <Plus className="size-3.5" strokeWidth={1.75} />
            Add Item
          </button>
        </form>

        {loading ? (
          <SkeletonBlock className="h-20 rounded-row" />
        ) : shopItems.length === 0 ? (
          <p className="rounded-row bg-inset p-3 text-[12px] text-ink-2">
            No shop items yet.
          </p>
        ) : (
          <div className="space-y-2">
            {shopItems.map((item) => (
              <SpecRow
                key={item.id}
                icon={<Coins className="size-3.5" strokeWidth={1.75} />}
                label={item.title}
                value={
                  <span className="inline-flex items-center gap-2">
                    <span className="font-mono text-[12px] text-accent-text">
                      {formatNumber(item.costPoints)} pts
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteShopItem(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="grid size-7 place-items-center rounded-full bg-surface text-ink-2 hover:text-ink cursor-pointer"
                    >
                      <Trash2 className="size-3.5" strokeWidth={1.75} />
                    </button>
                  </span>
                }
              />
            ))}
          </div>
        )}
      </PebbleCard>

      {/* Live Challenges */}
      <PebbleCard className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-inset text-ink">
              <Trophy className="size-4" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-[14px] font-medium text-ink">
                Stream Challenges
              </h2>
              <p className="text-[11px] text-ink-2">
                In-match goals for viewers to back
              </p>
            </div>
          </div>
          <StatusPill variant="neutral">{challenges.length} total</StatusPill>
        </div>

        <form
          onSubmit={handleCreateChallenge}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={newChallengeTitle}
            onChange={(e) => setNewChallengeTitle(e.target.value)}
            placeholder="Challenge title (e.g. 15+ Kills)"
            aria-label="Challenge title"
            className="h-9 min-w-[180px] flex-1 rounded-full bg-inset px-3 text-[12px] text-ink placeholder:text-ink-2 focus:outline-2 focus:outline-accent"
          />
          <input
            type="number"
            value={newChallengeTarget}
            onChange={(e) => setNewChallengeTarget(e.target.value)}
            placeholder="Target"
            aria-label="Challenge target"
            className="h-9 w-24 rounded-full bg-inset px-3 font-mono text-[12px] text-ink focus:outline-2 focus:outline-accent"
          />
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-accent-btn px-4 text-[12px] font-medium text-accent-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
          >
            <Plus className="size-3.5" strokeWidth={1.75} />
            Launch
          </button>
        </form>

        <div className="space-y-2">
          {challenges.slice(0, 6).map((c) => (
            <SpecRow
              key={c.id}
              icon={<Flame className="size-3.5" strokeWidth={1.75} />}
              label={c.title}
              value={
                c.status === 'active' ? (
                  <button
                    type="button"
                    onClick={() => handleSettleChallenge(c.id)}
                    className="rounded-full bg-accent-btn px-2.5 py-1 text-[11px] font-medium text-accent-ink cursor-pointer"
                  >
                    Settle
                  </button>
                ) : (
                  <StatusPill variant={c.status === 'won' ? 'win' : 'loss'}>
                    {c.status}
                  </StatusPill>
                )
              }
            />
          ))}
        </div>
      </PebbleCard>

      {/* Predictions */}
      <PebbleCard className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-inset text-ink">
              <MessageSquare className="size-4" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-[14px] font-medium text-ink">Predictions</h2>
              <p className="text-[11px] text-ink-2">
                Live match outcome polls
              </p>
            </div>
          </div>
          <StatusPill variant="neutral">{predictions.length} polls</StatusPill>
        </div>

        <form
          onSubmit={handleCreatePrediction}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={predQuestion}
            onChange={(e) => setPredQuestion(e.target.value)}
            placeholder="Prediction question..."
            aria-label="Prediction question"
            className="h-9 min-w-[180px] flex-1 rounded-full bg-inset px-3 text-[12px] text-ink placeholder:text-ink-2 focus:outline-2 focus:outline-accent"
          />
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-accent-btn px-4 text-[12px] font-medium text-accent-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
          >
            Open Poll
          </button>
        </form>

        <div className="space-y-2">
          {predictions.slice(0, 5).map((p) => (
            <SpecRow
              key={p.id}
              label={p.title}
              value={
                p.status === 'open' ? (
                  <span className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleResolvePrediction(p.id, 'win')}
                      className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-accent-btn hover:text-accent-ink cursor-pointer"
                    >
                      Win
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolvePrediction(p.id, 'loss')}
                      className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-accent-btn hover:text-accent-ink cursor-pointer"
                    >
                      Loss
                    </button>
                  </span>
                ) : (
                  <StatusPill variant="neutral">{p.status}</StatusPill>
                )
              }
            />
          ))}
        </div>
      </PebbleCard>
    </div>
  );
}

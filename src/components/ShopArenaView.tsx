import { CheckCircle2, Coins, Gift, RefreshCw, ShoppingBag, Sparkles, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { formatNumber } from '../lib/constants';
import {
 fetchMyRedemptions,
 fetchPublicShopItems,
 redeemShopItemApi,
 type PublicShopItem,
 type ShopRedemptionItem,
} from '../lib/hubApi';

interface ShopArenaViewProps {
 onNotify: (msg: string) => void;
}

const TYPE_META: Record<string, { label: string; accent: string }> = {
 priority_queue: { label: 'Priority Queue Pass', accent: 'text-cyan-300 border-cyan-500/30 bg-cyan-500/10' },
 map_pick: { label: 'Map Pick', accent: 'text-accent-text border-transparent bg-inset' },
 weapon_challenge: { label: 'Weapon Challenge', accent: 'text-rose-300 border-rose-500/30 bg-rose-500/10' },
 custom: { label: 'Custom Reward', accent: 'text-ink border-transparent bg-inset' },
};

export function ShopArenaView({ onNotify }: ShopArenaViewProps) {
 const { firebaseUser, account, getIdToken, signInWithGoogle, refreshAccount } = useAuth();
 const [items, setItems] = useState<PublicShopItem[]>([]);
 const [myRedemptions, setMyRedemptions] = useState<ShopRedemptionItem[]>([]);
 const [loading, setLoading] = useState(true);
 const [streamerFilter, setStreamerFilter] = useState<string>('all');
 const [notesByItem, setNotesByItem] = useState<Record<number, string>>({});
 const [redeemingId, setRedeemingId] = useState<number | null>(null);

 const loadShop = useCallback(async () => {
 setLoading(true);
 try {
 const res = await fetchPublicShopItems();
 setItems(res.items);
 if (firebaseUser) {
 const token = await getIdToken();
 if (token) {
 const redRes = await fetchMyRedemptions(token);
 setMyRedemptions(redRes.redemptions);
 }
 } else {
 setMyRedemptions([]);
 }
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to load Points Shop.');
 } finally {
 setLoading(false);
 }
 }, [firebaseUser, getIdToken, onNotify]);

 useEffect(() => {
 void loadShop();
 }, [loadShop]);

 const streamers = useMemo(() => {
 const map = new Map<number, string>();
 for (const item of items) {
 map.set(item.streamerId, item.streamerName);
 }
 return Array.from(map.entries());
 }, [items]);

 const visibleItems = useMemo(() => {
 if (streamerFilter === 'all') return items;
 const id = Number(streamerFilter);
 return items.filter((i) => i.streamerId === id);
 }, [items, streamerFilter]);

 const handleRedeem = async (item: PublicShopItem) => {
 if (!firebaseUser) {
 await signInWithGoogle();
 return;
 }
 const token = await getIdToken();
 if (!token) return;
 setRedeemingId(item.id);
 try {
 const res = await redeemShopItemApi(token, item.id, notesByItem[item.id] ?? '');
 setNotesByItem((prev) => ({ ...prev, [item.id]: '' }));
 await Promise.all([refreshAccount(), loadShop()]);
 if (res.priorityAppliedNow) {
 onNotify(`Redeemed "${item.title}"! +10 Priority Boost applied to your active queue spot.`);
 } else if (res.priorityPassSaved) {
 onNotify(`Redeemed "${item.title}"! Saved a 1-time Priority Queue Pass for your next join.`);
 } else {
 onNotify(`Redeemed "${item.title}" for ${formatNumber(item.costPoints)} pts! Sent to streamer.`);
 }
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Redemption failed.');
 } finally {
 setRedeemingId(null);
 }
 };

 return (
 <div className="space-y-6">
 {/* Header & Balance */}
 <section className="flex flex-col justify-between gap-4 rounded-xl bg-surface pebble-card p-5 sm:flex-row sm:items-center">
 <div>
 <div className="flex items-center gap-2">
 <ShoppingBag className="h-4 w-4 text-accent-text" />
 <h2 className="font-display text-2xl font-bold text-white">Streamer Points Shop</h2>
 </div>
 <p className="mt-1 text-xs text-ink-2">
 Spend points earned from Predictions, Weekly/Monthly Quests, and Beat the Streamer challenges on map picks, weapon challenges, and Priority Queue Passes.
 </p>
 </div>

 <div className="flex flex-wrap items-center gap-2.5 shrink-0">
 {account && (
 <div className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-inset px-3 py-1.5 font-mono text-xs font-bold text-accent-text tabular-nums">
 <Coins className="h-3.5 w-3.5" />
 {formatNumber(account.points)} pts
 </div>
 )}
 <select
 value={streamerFilter}
 onChange={(e) => setStreamerFilter(e.target.value)}
 aria-label="Filter shop by streamer"
 className="h-9 rounded-md border border-transparent bg-inset px-3 text-xs text-white focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 >
 <option value="all">All Streamers</option>
 {streamers.map(([id, name]) => (
 <option key={id} value={String(id)}>
 {name}
 </option>
 ))}
 </select>
 <button
 type="button"
 onClick={loadShop}
 disabled={loading}
 className="inline-flex h-9 items-center gap-1.5 rounded-md border border-transparent bg-inset px-3 text-xs text-ink hover:opacity-90 cursor-pointer"
 >
 <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
 Refresh
 </button>
 </div>
 </section>

 {/* Catalog Grid */}
 {loading && items.length === 0 ? (
 <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
 {[1, 2, 3].map((k) => (
 <div key={k} className="h-48 animate-pulse rounded-xl bg-surface pebble-card" />
 ))}
 </div>
 ) : visibleItems.length === 0 ? (
 <section className="rounded-xl bg-surface pebble-card p-10 text-center space-y-3">
 <Gift className="mx-auto h-9 w-9 text-ink-2" />
 <h3 className="font-display text-2xl font-bold text-white">No Shop Rewards Listed Yet</h3>
 <p className="mx-auto max-w-md text-xs text-ink-2">
 Verified streamers can add Priority Queue Passes, Map Picks, and custom stream rewards in{' '}
 <Link to="/studio/engagement" className="text-accent-text hover:underline">
 Streamer Studio → Engagement
 </Link>.
 </p>
 </section>
 ) : (
 <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
 {visibleItems.map((item) => {
 const meta = TYPE_META[item.itemType] ?? TYPE_META.custom;
 const canAfford = !account || account.points >= item.costPoints;
 return (
 <div
 key={item.id}
 className="flex flex-col justify-between rounded-xl bg-surface pebble-card p-5 space-y-4"
 >
 <div className="space-y-2.5">
 <div className="flex items-center justify-between gap-2">
 <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${meta.accent}`}>
 {meta.label}
 </span>
 <span className="font-mono text-sm font-bold text-accent-text tabular-nums">
 {formatNumber(item.costPoints)} pts
 </span>
 </div>

 <div>
 <h3 className="font-display text-xl font-bold text-white">{item.title}</h3>
 <p className="text-[11px] text-ink-2">
 Creator:{' '}
 <Link
 to={`/p/${item.streamerCopsUserId}`}
 className="font-semibold text-ink hover:text-accent-text"
 >
 {item.streamerName}
 </Link>
 </p>
 </div>

 {item.description && (
 <p className="text-xs leading-relaxed text-ink">{item.description}</p>
 )}

 {item.itemType === 'priority_queue' && (
 <p className="inline-flex items-center gap-1.5 text-[11px] text-cyan-300">
 <Zap className="h-3.5 w-3.5 shrink-0" />
 Instant +10 queue priority boost (or saved for your next queue join)
 </p>
 )}

 <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-ink-2">
 {item.cooldownMinutes > 0 && <span>Cooldown: {item.cooldownMinutes}m</span>}
 {item.maxPerStream != null && <span>Limit: {item.maxPerStream}/stream</span>}
 </div>
 </div>

 <div className="space-y-2 border-t border-transparent pt-3">
 {item.itemType !== 'priority_queue' && (
 <input
 type="text"
 maxLength={140}
 value={notesByItem[item.id] ?? ''}
 onChange={(e) =>
 setNotesByItem((prev) => ({ ...prev, [item.id]: e.target.value }))
 }
 placeholder={
 item.itemType === 'map_pick'
 ? 'Which map? (e.g. Bureau, Plaza...)'
 : item.itemType === 'weapon_challenge'
 ? 'Which weapon? (e.g. Deagle only...)'
 : 'Optional note for the streamer...'
 }
 className="h-9 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-white placeholder:text-ink-2 focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 )}
 <button
 type="button"
 disabled={redeemingId === item.id || (Boolean(account) && !canAfford)}
 onClick={() => handleRedeem(item)}
 className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-accent-btn text-accent-btn-fg px-3.5 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 <Sparkles className="h-3.5 w-3.5" />
 {!firebaseUser
 ? 'Sign In to Redeem'
 : !canAfford
 ? `Need ${formatNumber(item.costPoints - (account?.points ?? 0))} more pts`
 : redeemingId === item.id
 ? 'Redeeming...'
 : `Redeem (${formatNumber(item.costPoints)} pts)`}
 </button>
 </div>
 </div>
 );
 })}
 </div>
 )}

 {/* My Redemption History */}
 {firebaseUser && myRedemptions.length > 0 && (
 <section className="rounded-xl bg-surface pebble-card p-6 space-y-4">
 <div className="flex items-center gap-2">
 <CheckCircle2 className="h-4 w-4 text-emerald-400" />
 <h3 className="font-display text-xl font-bold text-white">Your Recent Redemptions</h3>
 </div>
 <div className="divide-y divide-[var(--border-highlight)]">
 {myRedemptions.slice(0, 12).map((r) => (
 <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
 <div className="min-w-0">
 <p className="font-semibold text-white">
 {r.itemTitle}{' '}
 <span className="font-normal text-ink-2">· {r.streamerName}</span>
 </p>
 {r.note && <p className="text-[11px] text-ink-2">Note: &ldquo;{r.note}&rdquo;</p>}
 {r.priorityPassUnused && (
 <p className="font-mono text-[11px] text-cyan-300">
 Unused Priority Pass ready for your next queue join
 </p>
 )}
 </div>
 <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums shrink-0">
 <span className="text-accent-text">-{formatNumber(r.costPaid)} pts</span>
 <span
 className={`uppercase font-semibold ${
 r.status === 'fulfilled'
 ? 'text-emerald-400'
 : r.status === 'refunded'
 ? 'text-sky-400'
 : 'text-accent-text'
 }`}
 >
 {r.status}
 </span>
 </div>
 </div>
 ))}
 </div>
 </section>
 )}
 </div>
 );
}

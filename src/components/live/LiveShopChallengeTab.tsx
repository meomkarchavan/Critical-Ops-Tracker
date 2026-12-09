import { Link } from 'react-router-dom';
import { Flame, ShoppingBag, Zap } from 'lucide-react';
import type { PublicShopItem, StreamerChallengeDetail } from '../../lib/hubApi';
import { formatNumber } from '../../lib/constants';

interface LiveShopChallengeTabProps {
 spotlightShopItems: PublicShopItem[];
 spotlightChallenges: StreamerChallengeDetail[];
 account: { points: number } | null;
 shopNote: string;
 onShopNoteChange: (note: string) => void;
 redeemBusyId: number | null;
 challengeBusyId: number | null;
 onQuickRedeem: (item: PublicShopItem) => void;
 onJoinChallenge: (challengeId: number) => void;
}

export function LiveShopChallengeTab({
 spotlightShopItems,
 spotlightChallenges,
 account,
 shopNote,
 onShopNoteChange,
 redeemBusyId,
 challengeBusyId,
 onQuickRedeem,
 onJoinChallenge,
}: LiveShopChallengeTabProps) {
 const hasAny = spotlightShopItems.length > 0 || spotlightChallenges.length > 0;

 if (!hasAny) {
 return (
 <div className="rounded-xl bg-surface pebble-card p-5 text-center text-xs text-ink-2">
 No active shop items or Beat the Streamer challenges right now.
 </div>
 );
 }

 return (
 <div className="space-y-4">
 {/* Compact Spend Points Shop Panel */}
 {spotlightShopItems.length > 0 && (
 <div className="rounded-xl bg-surface pebble-card p-5 space-y-3.5">
 <div className="flex items-center justify-between gap-2">
 <div className="flex items-center gap-2">
 <ShoppingBag className="h-4 w-4 text-accent-text" />
 <h3 className="font-display text-lg font-bold text-white">Spend Points</h3>
 </div>
 <Link
 to="/community/shop"
 className="text-[11px] font-medium text-accent-text hover:text-accent-text whitespace-nowrap"
 >
 Full Shop →
 </Link>
 </div>

 {account && (
 <div className="flex items-center justify-between rounded-md bg-inset px-3 py-1.5 text-[11px]">
 <span className="text-ink-2">Your balance</span>
 <span className="font-mono font-semibold text-accent-text tabular-nums">
 {formatNumber(account.points)} pts
 </span>
 </div>
 )}

 <input
 type="text"
 maxLength={120}
 value={shopNote}
 onChange={(e) => onShopNoteChange(e.target.value)}
 placeholder="Note (map or weapon)"
 className="h-8 w-full rounded-md border border-transparent bg-inset px-2.5 text-[11px] text-white placeholder:text-ink-2 focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />

 <div className="space-y-2">
 {spotlightShopItems.slice(0, 4).map((item) => {
 const canAfford = !account || account.points >= item.costPoints;
 return (
 <div
 key={item.id}
 className="flex items-center justify-between gap-2 rounded-lg bg-inset px-3 py-2.5"
 >
 <div className="min-w-0">
 <div className="flex items-center gap-1.5">
 <p className="truncate text-xs font-semibold text-white">{item.title}</p>
 {item.itemType === 'priority_queue' && (
 <Zap className="h-3 w-3 shrink-0 text-accent-text" />
 )}
 </div>
 <p className="font-mono text-[11px] text-accent-text tabular-nums">
 {formatNumber(item.costPoints)} pts
 </p>
 </div>
 <button
 type="button"
 disabled={redeemBusyId === item.id || (Boolean(account) && !canAfford)}
 onClick={() => onQuickRedeem(item)}
 className="shrink-0 rounded-md bg-accent-btn text-accent-btn-fg px-2.5 py-1.5 text-[11px] font-semibold hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap"
 >
 {redeemBusyId === item.id ? '...' : 'Redeem'}
 </button>
 </div>
 );
 })}
 </div>
 </div>
 )}

 {/* Compact Active Challenge Widget */}
 {spotlightChallenges.length > 0 && (
 <div className="rounded-xl bg-surface pebble-card p-5 space-y-3">
 <div className="flex items-center justify-between gap-2">
 <div className="flex items-center gap-2">
 <Flame className="h-4 w-4 text-accent-text" />
 <h3 className="font-display text-lg font-bold text-white">Active Challenge</h3>
 </div>
 <Link
 to="/community/challenges"
 className="text-[11px] font-medium text-accent-text hover:text-accent-text whitespace-nowrap"
 >
 Standings →
 </Link>
 </div>

 {spotlightChallenges.slice(0, 2).map((ch) => (
 <div
 key={ch.id}
 className="rounded-lg bg-inset p-3 space-y-2.5"
 >
 <div>
 <p className="text-xs font-semibold text-white">{ch.title}</p>
 <p className="mt-0.5 font-mono text-[11px] text-ink-2 tabular-nums">
 Reward: +{formatNumber(ch.rewardPoints)} pts · {ch.participantCount} joined · Min{' '}
 {ch.minMatches} matches
 </p>
 </div>
 {ch.isJoined ? (
 <div className="rounded bg-emerald-500/15 px-2.5 py-1.5 text-center font-mono text-[11px] font-semibold text-emerald-300">
 Joined — Play ranked matches to beat {ch.streamerIgn}!
 </div>
 ) : (
 <button
 type="button"
 disabled={challengeBusyId === ch.id}
 onClick={() => onJoinChallenge(ch.id)}
 className="w-full rounded-md bg-accent-btn text-accent-btn-fg py-1.5 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 {challengeBusyId === ch.id ? 'Joining...' : 'Join Challenge'}
 </button>
 )}
 </div>
 ))}
 </div>
 )}
 </div>
 );
}

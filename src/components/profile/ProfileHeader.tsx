import { Link } from 'react-router-dom';
import {
 Award,
 Crosshair,
 GitCompare,
 RefreshCw,
 ShieldAlert,
 ShieldCheck,
 Skull,
 Swords,
 TrendingUp,
 Trophy,
 Users,
} from 'lucide-react';
import {
 CLAN_RANK_LABELS,
 formatDecimal,
 formatNumber,
 getRankLabel,
} from '../../lib/constants';
import type { PlayerInsightsResponse } from '../../lib/hubApi';
import type { Profile } from '../../lib/types';
import { RankEmblem } from '../RankEmblem';
import { KpiCard } from '../ui/KpiCard';
import { PebbleCard } from '../ui/PebbleCard';
import { SpecRow } from '../ui/SpecRow';
import { StatusPill } from '../ui/StatusPill';

interface ProfileHeaderProps {
 profile: Profile;
 overviewInsights: PlayerInsightsResponse | null;
 syncing: boolean;
 onManualSync: () => void;
 selectedSeason: number | 'all';
 onSeasonChange: (season: number | 'all') => void;
}

export function ProfileHeader({
 profile,
 overviewInsights,
 syncing,
 onManualSync,
 selectedSeason,
 onSeasonChange,
}: ProfileHeaderProps) {
 const userId = profile.basic_info.user_id;
 const level = profile.basic_info.player_level?.level ?? 1;

 const ranked = profile.stats.ranked;
 const seasonal = profile.stats.seasonal_stats ?? [];
 const availableSeasons = [...new Set(seasonal.map((st) => st.season))].sort((a, b) => b - a);
 const filteredSeasonal =
 selectedSeason === 'all'
 ? seasonal
 : seasonal.filter((st) => st.season === selectedSeason);

 const totalKills = filteredSeasonal.reduce((s, st) => s + (st.ranked?.k ?? 0), 0);
 const totalDeaths = Math.max(
 1,
 filteredSeasonal.reduce((s, st) => s + (st.ranked?.d ?? 0), 0)
 );
 const totalAssists = filteredSeasonal.reduce((s, st) => s + (st.ranked?.a ?? 0), 0);
 const seasonalWins = filteredSeasonal.reduce((s, st) => s + (st.ranked?.w ?? 0), 0);
 const seasonalLosses = filteredSeasonal.reduce((s, st) => s + (st.ranked?.l ?? 0), 0);
 const totalWins =
 selectedSeason === 'all' && seasonalWins + seasonalLosses === 0
 ? (ranked.wins ?? 0)
 : seasonalWins;
 const totalLosses =
 selectedSeason === 'all' && seasonalWins + seasonalLosses === 0
 ? (ranked.losses ?? 0)
 : seasonalLosses;
 const totalGames = totalWins + totalLosses;

 const kd = totalKills / totalDeaths;
 const kda = (totalKills + totalAssists * 0.5) / totalDeaths;
 const winRate = totalGames > 0 ? (totalWins / totalGames) * 100 : 0;

 const clanTag = profile.clan?.basic_info?.tag;
 const clanId = profile.clan?.basic_info?.id
 ? String(profile.clan.basic_info.id)
 : clanTag;

 return (
 <div className="space-y-4">
 {/* Identity & Rank Emblem Card */}
 <PebbleCard className="space-y-4">
 <div className="flex items-start gap-3.5">
 <RankEmblem
 rank={ranked.rank}
 placementMatchesLeft={ranked.placement_matches_left}
 globalPosition={ranked.global_position}
 size={52}
 />
 <div className="min-w-0 flex-1 space-y-1">
 <div className="flex flex-wrap items-center gap-1.5">
 {clanTag && clanId && (
 <Link
 to={`/clan/${encodeURIComponent(clanId)}`}
 className="font-mono text-[13px] font-semibold text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-accent"
 >
 [{clanTag}]
 </Link>
 )}
 <h1 className="truncate font-display text-[22px] font-semibold tracking-tight text-ink">
 {profile.basic_info.name}
 </h1>
 </div>

 <div className="flex flex-wrap items-center gap-1.5">
 {overviewInsights?.player?.isVerified && (
 <StatusPill variant="win">
 <ShieldCheck className="size-3" strokeWidth={1.75} />
 Verified
 </StatusPill>
 )}
 {profile.ban && (
 <StatusPill variant="warn">
 <ShieldAlert className="size-3" strokeWidth={1.75} />
 Restricted
 </StatusPill>
 )}
 <span className="font-mono text-[11px] tabular-nums text-ink-2">
 ID {userId} · Lv.{level}
 </span>
 </div>
 </div>
 </div>

 {/* Action Buttons */}
 <div className="flex flex-wrap items-center gap-2">
 <Link
 to={`/compare?a=${userId}`}
 className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-accent-btn px-3.5 py-2 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap"
 >
 <GitCompare className="size-3.5" strokeWidth={1.75} />
 Compare vs. Me
 </Link>

 {overviewInsights?.isRegistered ? (
 <button
 type="button"
 disabled={syncing}
 onClick={onManualSync}
 className="inline-flex items-center justify-center gap-1.5 rounded-full bg-inset px-3.5 py-2 text-[12px] font-medium text-ink transition-colors hover:bg-inset/80 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap cursor-pointer"
 >
 <RefreshCw
 className={`size-3.5 ${syncing ? 'animate-spin' : ''}`}
 strokeWidth={1.75}
 />
 Sync
 </button>
 ) : (
 <Link
 to="/account"
 className="inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-btn px-3.5 py-2 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap"
 >
 Claim &amp; Auto-Sync →
 </Link>
 )}
 </div>
 </PebbleCard>

 {/* Season Filter + 2x2 KPI Grid */}
 {availableSeasons.length > 0 && (
 <div className="flex items-center justify-between gap-2 px-1">
 <span className="text-[11px] font-medium uppercase tracking-wider text-ink-2">
 Stats Scope
 </span>
 <select
 aria-label="Filter profile stats by season"
 value={String(selectedSeason)}
 onChange={(e) => {
 const val = e.target.value;
 onSeasonChange(val === 'all' ? 'all' : Number(val));
 }}
 className="cursor-pointer rounded-full bg-inset px-3 py-1 text-[12px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent"
 >
 <option value="all">All Seasons</option>
 {availableSeasons.map((s) => (
 <option key={s} value={String(s)}>
 Season {s}
 </option>
 ))}
 </select>
 </div>
 )}
 <div className="grid grid-cols-2 gap-3">
 <KpiCard
 icon={<Crosshair className="size-4" strokeWidth={1.75} />}
 label="K/D"
 value={formatDecimal(kd, 2)}
 subtext={`${formatNumber(totalDeaths)} deaths`}
 />
 <KpiCard
 icon={<Trophy className="size-4" strokeWidth={1.75} />}
 label="Win Rate"
 value={`${formatDecimal(winRate, 1)}%`}
 subtext={`${totalWins}W · ${totalLosses}L`}
 />
 <KpiCard
 icon={<Swords className="size-4" strokeWidth={1.75} />}
 label="KDA"
 value={formatDecimal(kda, 2)}
 subtext={`${formatNumber(totalAssists)} assists`}
 />
 <KpiCard
 icon={<Skull className="size-4" strokeWidth={1.75} />}
 label="Kills"
 value={formatNumber(totalKills)}
 subtext="Ranked"
 />
 </div>

 {/* Division & Percentile SpecRows */}
 <PebbleCard className="space-y-2">
 <h2 className="px-1 text-[12px] font-medium text-ink-2">
 Division &amp; Standing
 </h2>
 <SpecRow
 icon={<Award className="size-3.5" strokeWidth={1.75} />}
 label="Division"
 value={getRankLabel(ranked.rank, ranked.placement_matches_left)}
 highlightValue
 />
 <SpecRow
 icon={<TrendingUp className="size-3.5" strokeWidth={1.75} />}
 label="MMR"
 value={formatNumber(ranked.mmr)}
 />
 <SpecRow
 label="Peak Rank"
 value={getRankLabel(ranked.highest_rank)}
 />
 {ranked.global_position > 0 && (
 <SpecRow
 label="Global Rank"
 value={`#${formatNumber(ranked.global_position)}`}
 />
 )}
 {profile.clan?.basic_info?.name && clanId && (
 <SpecRow
 icon={<Users className="size-3.5" strokeWidth={1.75} />}
 label="Clan"
 value={
 <Link
 to={`/clan/${encodeURIComponent(clanId)}`}
 className="text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-accent"
 >
 {profile.clan.basic_info.name}
 {typeof profile.clan.member_rank === 'number' &&
 CLAN_RANK_LABELS[profile.clan.member_rank] &&
 ` · ${CLAN_RANK_LABELS[profile.clan.member_rank]}`}
 </Link>
 }
 />
 )}
 </PebbleCard>
 </div>
 );
}

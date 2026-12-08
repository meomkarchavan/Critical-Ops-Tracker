import type { LeaderboardType } from './types';

export const MAPS_BY_ID: Record<number, string> = {
  613: 'Canals',
  615: 'Plaza',
  617: 'Legacy',
  618: 'Grounded',
  619: 'Bureau',
  839: 'Brewery',
  841: 'Division',
  1311: 'Uplink',
  1312: 'Yard',
  1360: 'Raid',
  4483: 'Heat',
  6655: 'Warehouse',
  6670: 'Gallery',
  6677: 'Port',
  7201: 'Park',
  7316: 'Purify',
  7554: 'Cargo',
  7584: 'Arctic',
  8024: 'Bout',
  8427: 'Soar',
  8872: 'Shanty',
  9310: 'Hangar',
  13410: 'Village',
  14066: 'Impasse',
  15028: 'Overhaul',
  15391: 'Castello',
};

export interface AutohostGameModeOption {
  id: number;
  name: string;
  description: string;
  validMapIds: number[];
}

export const AUTOHOST_GAME_MODES: AutohostGameModeOption[] = [
  {
    id: 15847,
    name: 'Tournament Mode',
    description: 'Official 5v5 competitive ruleset with overtime and side swap.',
    validMapIds: [613, 615, 617, 618, 619, 1360, 6677, 8427, 13410, 15391],
  },
  {
    id: 15773,
    name: 'Defuse',
    description: 'Classic Coalition vs. Breach bomb plant and defusal.',
    validMapIds: [
      613, 615, 617, 618, 619, 1311, 1312, 1360, 6677, 7201, 7316, 7584, 8024, 8427, 8872, 13410,
      15391,
    ],
  },
  {
    id: 18850,
    name: 'Wingman',
    description: 'Fast 2v2 single-site tactical defuse rounds.',
    validMapIds: [613, 615, 617, 619, 1360, 13410, 15391],
  },
  {
    id: 15777,
    name: 'Team Deathmatch',
    description: 'Continuous respawn firefight for aim warmups and drills.',
    validMapIds: [
      613, 615, 617, 618, 619, 839, 841, 1311, 1312, 1360, 4483, 6655, 6670, 6677, 7201, 7316,
      7554, 7584, 8024, 8427, 8872, 9310, 13410, 14066, 15028, 15391,
    ],
  },
  {
    id: 15775,
    name: 'Elimination',
    description: 'No-respawn arena rounds on compact CQB maps.',
    validMapIds: [6655, 14066, 15028],
  },
  {
    id: 15776,
    name: 'Gungame',
    description: 'Weapon progression race across every weapon tier.',
    validMapIds: [839, 841, 1311, 1312, 4483, 6655, 6670, 7201, 7554, 7584, 8024, 9310, 14066, 15028],
  },
  {
    id: 15860,
    name: 'Rush',
    description: 'Accelerated tempo mode across the full map pool.',
    validMapIds: [
      613, 615, 617, 618, 619, 839, 841, 1311, 1312, 1360, 4483, 6655, 6670, 6677, 7201, 7316,
      7554, 7584, 8024, 8427, 8872, 9310, 13410, 14066, 15028, 15391,
    ],
  },
  {
    id: 15846,
    name: 'Manhunt',
    description: 'Asymmetric target pursuit on Purify.',
    validMapIds: [7316],
  },
  {
    id: 15861,
    name: 'Defend',
    description: 'Hold-the-position defensive scenario on Shanty.',
    validMapIds: [8872],
  },
  {
    id: 18596,
    name: 'Manhunt Z',
    description: 'Infected variant of Manhunt on Purify.',
    validMapIds: [7316],
  },
];

export const EXTRA_GAME_MODE_NAMES: Record<number, string> = {
  7244: 'Ranked Defuse',
  7243: 'Casual Defuse',
  7245: 'Deathmatch',
  7246: 'Gun Game',
  15773: 'Defuse',
  15775: 'Elimination',
  15776: 'Gungame',
  15777: 'Team Deathmatch',
  15846: 'Manhunt',
  15847: 'Tournament Mode',
  15860: 'Rush',
  15861: 'Defend',
  18596: 'Manhunt Z',
  18850: 'Wingman',
};

export interface RoomPreset {
  id: string;
  label: string;
  subtitle: string;
  roomName: string;
  gameModeId: number;
  mapId: number;
}

export const ROOM_PRESETS: RoomPreset[] = [
  {
    id: 'tourney-bureau',
    label: '5v5 Tournament Scrim',
    subtitle: 'Tournament Mode · Bureau',
    roomName: 'COPS Scrim 5v5',
    gameModeId: 15847,
    mapId: 619,
  },
  {
    id: 'wingman-canals',
    label: '2v2 Wingman Clash',
    subtitle: 'Wingman · Canals',
    roomName: 'Wingman 2v2',
    gameModeId: 18850,
    mapId: 613,
  },
  {
    id: 'defuse-plaza',
    label: 'Custom Defuse Lobby',
    subtitle: 'Defuse · Plaza',
    roomName: 'Custom Defuse',
    gameModeId: 15773,
    mapId: 615,
  },
  {
    id: 'warmup-tdm',
    label: 'Aim Warmup TDM',
    subtitle: 'Team Deathmatch · Cargo',
    roomName: 'Warmup TDM',
    gameModeId: 15777,
    mapId: 7554,
  },
];

export const LEADERBOARD_TYPE_OPTIONS: Array<{ value: LeaderboardType; label: string; unit: string }> = [
  { value: 'mmr', label: 'MMR', unit: 'MMR' },
  { value: 'kills', label: 'Kills', unit: 'Kills' },
  { value: 'wins', label: 'Wins', unit: 'Wins' },
  { value: 'mvp', label: 'MVPs', unit: 'MVPs' },
  { value: 'xp', label: 'Season XP', unit: 'XP' },
  { value: 'assists', label: 'Assists', unit: 'Assists' },
  { value: 'matches', label: 'Matches', unit: 'Matches' },
  { value: 'deaths', label: 'Deaths', unit: 'Deaths' },
  { value: 'losses', label: 'Losses', unit: 'Losses' },
];

export const LEADERBOARD_RANK_FILTERS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All Ranks' },
  { value: '9', label: 'Elite Ops' },
  { value: '8', label: 'Spec Ops' },
  { value: '7', label: 'Master' },
  { value: '6', label: 'Diamond' },
  { value: '5', label: 'Platinum' },
  { value: '4', label: 'Gold' },
  { value: '3', label: 'Silver' },
  { value: '2', label: 'Bronze' },
  { value: '1', label: 'Iron' },
  { value: '0', label: 'Placement' },
];

export const CLAN_RANK_LABELS: Record<number, string> = {
  10: 'Member',
  20: 'Officer',
  30: 'Co-Leader',
  40: 'Leader',
};

export const ACCOUNT_AGE_LABELS: Record<string, string> = {
  '1w': 'Under 1 week',
  '1m': '1+ month',
  '3m': '3+ months',
  '1y': '1+ year',
  '2y': '2+ years',
  '3y': '3+ years',
  '4y': '4+ years',
  '5y+': '5+ years veteran',
};

export function getMapName(mapId: number): string {
  return MAPS_BY_ID[mapId] ?? `Map #${mapId}`;
}

export function getGameModeName(modeId: number): string {
  return EXTRA_GAME_MODE_NAMES[modeId] ?? `Mode #${modeId}`;
}

export function getRankLabel(rank: number, placementMatchesLeft = 0): string {
  if (rank <= 0 || placementMatchesLeft > 0) return 'Unranked';
  const tierNames = [
    'Unranked',
    'Iron',
    'Bronze',
    'Silver',
    'Gold',
    'Platinum',
    'Diamond',
    'Master',
    'Spec Ops',
    'Elite Ops',
  ];
  if (rank < tierNames.length) return tierNames[rank];
  if (rank >= 12) return 'Elite Ops';
  if (rank === 11) return 'Spec Ops';
  if (rank === 10) return 'Master';
  return `Rank ${rank}`;
}

export function getRankAccentClass(rank: number): string {
  if (rank >= 9) return 'text-amber-400';
  if (rank === 8) return 'text-sky-400';
  if (rank === 7) return 'text-violet-400';
  if (rank === 6) return 'text-cyan-400';
  if (rank === 5) return 'text-emerald-400';
  if (rank === 4) return 'text-yellow-400';
  return 'text-slate-300';
}

export function getFactionName(factionId: number | undefined, teamIndex: number): string {
  if (factionId === 0) return 'Coalition';
  if (factionId === 1) return 'The Breach';
  return teamIndex === 0 ? 'Coalition' : 'The Breach';
}

export function computeKd(kills: number, deaths: number): number {
  if (deaths <= 0) return kills;
  return kills / deaths;
}

export function computeKda(kills: number, assists: number, deaths: number): number {
  if (deaths <= 0) return kills + assists;
  return (kills + assists) / deaths;
}

export function computeWinRate(wins: number, losses: number): number {
  const total = wins + losses;
  if (total <= 0) return 0;
  return (wins / total) * 100;
}

export function computeHeadshotPct(headshots: number, kills: number): number {
  if (kills <= 0) return 0;
  return Math.min(100, (headshots / kills) * 100);
}

export function formatNumber(n: number | undefined | null): string {
  if (n === undefined || n === null || Number.isNaN(n)) return '—';
  return new Intl.NumberFormat('en-US').format(n);
}

export function formatDecimal(n: number | undefined | null, digits = 2): string {
  if (n === undefined || n === null || Number.isNaN(n)) return '—';
  return n.toFixed(digits);
}

export function formatRelativeTimestamp(unixSeconds: number | null | undefined): string {
  if (!unixSeconds) return 'Unknown date';
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds);
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDurationSeconds(startSec: number, endSec: number): string {
  const total = Math.max(0, endSec - startSec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function formatIsoDate(iso: string | undefined | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const HERO_ARENA_IMAGE = '/src/assets/images/hero_tactical_arena_1796677509902.jpg';
export const ROOMS_BANNER_IMAGE = '/src/assets/images/banner_custom_rooms_1796677510633.jpg';

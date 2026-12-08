// Pure, deterministic Phase 3A helpers (browser-safe, shared across backend, frontend & unit tests)

// ============================================================================
// 1. Strict Clip URL Allowlist & Text Sanitization
// ============================================================================

export type ClipProvider = 'youtube' | 'twitch' | 'kick' | 'medal' | 'streamable';

export const ALLOWED_CLIP_HOSTS = new Set<string>([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'twitch.tv',
  'www.twitch.tv',
  'clips.twitch.tv',
  'kick.com',
  'www.kick.com',
  'medal.tv',
  'www.medal.tv',
  'streamable.com',
  'www.streamable.com',
]);

export interface ClipValidationResult {
  valid: boolean;
  normalizedUrl: string | null;
  provider: ClipProvider | null;
  embedId: string | null;
  error?: string;
}

export function sanitizeText(raw: string | null | undefined, maxLen: number): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeTags(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw
    .split(',')
    .map((t) =>
      t
        .toLowerCase()
        .replace(/[^a-z0-9\- ]/g, '')
        .trim()
        .slice(0, 24)
    )
    .filter(Boolean);
  return Array.from(new Set(cleaned)).slice(0, 6).join(',');
}

export function validateClipUrl(rawUrl: string | null | undefined): ClipValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, normalizedUrl: null, provider: null, embedId: null, error: 'Clip URL is required.' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > 500) {
    return { valid: false, normalizedUrl: null, provider: null, embedId: null, error: 'Clip URL is too long.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: null, provider: null, embedId: null, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalizedUrl: null,
      provider: null,
      embedId: null,
      error: 'Clip URL must use HTTPS.',
    };
  }

  if (parsed.username || parsed.password || parsed.port) {
    return {
      valid: false,
      normalizedUrl: null,
      provider: null,
      embedId: null,
      error: 'Clip URL must not include credentials or custom ports.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_CLIP_HOSTS.has(host)) {
    return {
      valid: false,
      normalizedUrl: null,
      provider: null,
      embedId: null,
      error:
        'Clip host not allowed. Use YouTube, Twitch, Kick, Medal.tv, or Streamable.',
    };
  }

  let provider: ClipProvider;
  let embedId: string | null = null;

  if (host === 'youtu.be' || host.endsWith('youtube.com')) {
    provider = 'youtube';
    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      if (/^[\w-]{6,20}$/.test(seg)) embedId = seg;
    } else {
      const v = parsed.searchParams.get('v');
      if (v && /^[\w-]{6,20}$/.test(v)) {
        embedId = v;
      } else {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && /^[\w-]{6,20}$/.test(parts[1] ?? '')) {
          embedId = parts[1];
        }
      }
    }
  } else if (host === 'clips.twitch.tv' || host.endsWith('twitch.tv')) {
    provider = 'twitch';
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (host === 'clips.twitch.tv' && parts[0] && /^[\w-]+$/.test(parts[0])) {
      embedId = parts[0];
    } else {
      const clipIdx = parts.indexOf('clip');
      if (clipIdx >= 0 && parts[clipIdx + 1] && /^[\w-]+$/.test(parts[clipIdx + 1])) {
        embedId = parts[clipIdx + 1];
      }
    }
  } else if (host.endsWith('kick.com')) {
    provider = 'kick';
  } else if (host.endsWith('medal.tv')) {
    provider = 'medal';
  } else {
    provider = 'streamable';
    const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    if (/^[a-zA-Z0-9]{4,16}$/.test(seg)) embedId = seg;
  }

  if (parsed.pathname === '/' && !parsed.search) {
    return {
      valid: false,
      normalizedUrl: null,
      provider: null,
      embedId: null,
      error: 'Link directly to a specific clip or video, not the homepage.',
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    provider,
    embedId,
  };
}

// ============================================================================
// 2. 24-Hour Queue Heatmap Bucketing & ISO Week Keys
// ============================================================================

export interface HourlyBucket {
  hourUtc: number;
  matches: number;
  intensity: number; // 0..100 normalized within this region
}

export interface RegionHeatmap {
  regionKey: string; // 'all' or numeric serverId string
  serverId: number | null;
  totalMatches: number;
  peakHourUtc: number;
  peakMatches: number;
  hours: HourlyBucket[];
}

export function buildHourlyHeatmaps(
  rows: Array<{ serverId: number; startedAt: number }>
): RegionHeatmap[] {
  const globalCounts = new Array<number>(24).fill(0);
  const byServer = new Map<number, number[]>();

  for (const r of rows) {
    if (!Number.isFinite(r.startedAt) || r.startedAt <= 0) continue;
    const hourUtc = new Date(r.startedAt * 1000).getUTCHours();
    if (hourUtc < 0 || hourUtc > 23) continue;

    globalCounts[hourUtc] += 1;

    if (Number.isInteger(r.serverId) && r.serverId > 0) {
      let arr = byServer.get(r.serverId);
      if (!arr) {
        arr = new Array<number>(24).fill(0);
        byServer.set(r.serverId, arr);
      }
      arr[hourUtc] += 1;
    }
  }

  const formatRegion = (regionKey: string, serverId: number | null, counts: number[]): RegionHeatmap => {
    const totalMatches = counts.reduce((sum, n) => sum + n, 0);
    let peakHourUtc = 0;
    let peakMatches = 0;
    for (let h = 0; h < 24; h++) {
      if (counts[h] > peakMatches) {
        peakMatches = counts[h];
        peakHourUtc = h;
      }
    }
    const hours: HourlyBucket[] = counts.map((matches, hourUtc) => ({
      hourUtc,
      matches,
      intensity: peakMatches > 0 ? Math.round((matches / peakMatches) * 100) : 0,
    }));
    return {
      regionKey,
      serverId,
      totalMatches,
      peakHourUtc,
      peakMatches,
      hours,
    };
  };

  const result: RegionHeatmap[] = [formatRegion('all', null, globalCounts)];
  const serverEntries = Array.from(byServer.entries())
    .map(([serverId, counts]) => formatRegion(String(serverId), serverId, counts))
    .sort((a, b) => b.totalMatches - a.totalMatches);

  return [...result, ...serverEntries];
}

/** Shifts UTC hour buckets to local hours using `new Date().getTimezoneOffset()` (minutes west of UTC). */
export function shiftHeatmapToLocal(
  utcHours: HourlyBucket[],
  tzOffsetMinutes: number
): Array<{ localHour: number; hourUtc: number; matches: number; intensity: number }> {
  const shiftHours = Math.round(-tzOffsetMinutes / 60);
  const buckets = new Array(24).fill(null).map((_, localHour) => ({
    localHour,
    hourUtc: ((localHour - shiftHours) % 24 + 24) % 24,
    matches: 0,
    intensity: 0,
  }));

  for (const h of utcHours) {
    const localHour = ((h.hourUtc + shiftHours) % 24 + 24) % 24;
    buckets[localHour] = {
      localHour,
      hourUtc: h.hourUtc,
      matches: h.matches,
      intensity: h.intensity,
    };
  }
  return buckets;
}

export function getIsoWeekKeyFromDate(d: Date): string {
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  const monday = new Date(utc);
  monday.setUTCDate(utc.getUTCDate() - (dayNum - 1));
  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${thursday.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getIsoWeekKeyFromUnix(unixSec: number): string {
  return getIsoWeekKeyFromDate(new Date(unixSec * 1000));
}

// ============================================================================
// 3. Single-Elimination Bracket MMR Seeding & Advancement
// ============================================================================

/** Standard tournament seed bracket order so #1 vs #2 only collide in Finals. */
export function buildSingleElimSeedOrder(bracketSize: number): number[] {
  let order = [1, 2];
  while (order.length < bracketSize) {
    const nextSize = order.length * 2;
    const expanded: number[] = [];
    for (const seed of order) {
      expanded.push(seed, nextSize + 1 - seed);
    }
    order = expanded;
  }
  return order;
}

export function getNextBracketSlot(roundNumber: number, matchIndex: number): {
  nextRound: number;
  nextMatchIndex: number;
  slot: 'teamA' | 'teamB';
} {
  return {
    nextRound: roundNumber + 1,
    nextMatchIndex: Math.floor(matchIndex / 2),
    slot: matchIndex % 2 === 0 ? 'teamA' : 'teamB',
  };
}

export interface SeededTeamInput {
  id: number;
  avgMmr: number;
}

export interface GeneratedBracketMatch {
  roundNumber: number;
  matchIndex: number;
  teamAId: number | null;
  teamBId: number | null;
  winnerTeamId: number | null;
  status: 'pending' | 'verified';
}

export function generateSingleElimBracket(
  teams: SeededTeamInput[],
  maxTeamsCap = 16
): {
  bracketSize: number;
  totalRounds: number;
  seededTeams: Array<{ id: number; avgMmr: number; seed: number }>;
  matches: GeneratedBracketMatch[];
} {
  if (teams.length < 2) {
    throw new Error('At least 2 registered teams are required to generate a bracket.');
  }

  const capped = [...teams]
    .sort((a, b) => b.avgMmr - a.avgMmr || a.id - b.id)
    .slice(0, maxTeamsCap);

  const seededTeams = capped.map((t, idx) => ({
    id: t.id,
    avgMmr: t.avgMmr,
    seed: idx + 1,
  }));

  let bracketSize = 2;
  while (bracketSize < seededTeams.length) {
    bracketSize *= 2;
  }
  const totalRounds = Math.round(Math.log2(bracketSize));

  const seedToTeamId = new Map<number, number>();
  for (const st of seededTeams) {
    seedToTeamId.set(st.seed, st.id);
  }

  const seedOrder = buildSingleElimSeedOrder(bracketSize);
  const grid = new Map<string, GeneratedBracketMatch>();

  // Create empty match slots for all rounds
  for (let r = 1; r <= totalRounds; r++) {
    const count = bracketSize / Math.pow(2, r);
    for (let m = 0; m < count; m++) {
      grid.set(`${r}:${m}`, {
        roundNumber: r,
        matchIndex: m,
        teamAId: null,
        teamBId: null,
        winnerTeamId: null,
        status: 'pending',
      });
    }
  }

  // Populate Round 1 from seed order
  const r1Count = bracketSize / 2;
  for (let m = 0; m < r1Count; m++) {
    const seedA = seedOrder[m * 2];
    const seedB = seedOrder[m * 2 + 1];
    const teamAId = seedToTeamId.get(seedA) ?? null;
    const teamBId = seedToTeamId.get(seedB) ?? null;
    const slot = grid.get(`1:${m}`)!;
    slot.teamAId = teamAId;
    slot.teamBId = teamBId;

    // Auto-advance BYE matches cleanly into Round 2
    if (teamAId && !teamBId) {
      slot.winnerTeamId = teamAId;
      slot.status = 'verified';
      if (totalRounds >= 2) {
        const next = getNextBracketSlot(1, m);
        const nextSlot = grid.get(`${next.nextRound}:${next.nextMatchIndex}`)!;
        if (next.slot === 'teamA') nextSlot.teamAId = teamAId;
        else nextSlot.teamBId = teamAId;
      }
    } else if (!teamAId && teamBId) {
      slot.winnerTeamId = teamBId;
      slot.status = 'verified';
      if (totalRounds >= 2) {
        const next = getNextBracketSlot(1, m);
        const nextSlot = grid.get(`${next.nextRound}:${next.nextMatchIndex}`)!;
        if (next.slot === 'teamA') nextSlot.teamAId = teamBId;
        else nextSlot.teamBId = teamBId;
      }
    }
  }

  const matches = Array.from(grid.values()).sort(
    (a, b) => a.roundNumber - b.roundNumber || a.matchIndex - b.matchIndex
  );

  return { bracketSize, totalRounds, seededTeams, matches };
}

// ============================================================================
// 4. Tournament Match Roster & Side Verification (No Autohost)
// ============================================================================

export interface TournamentMatchVerifyInput {
  teamAId: number;
  teamBId: number;
  rosterA: number[];
  rosterB: number[];
  teamSize: number;
  matchPlayers: Array<{ copsUserId: number; team: number }>;
  scoreTeam0: number;
  scoreTeam1: number;
  winningTeam: number;
}

export type TournamentMatchVerifyResult =
  | {
      ok: true;
      teamASide: 0 | 1;
      scoreA: number;
      scoreB: number;
      winnerTeamId: number;
      matchedA: number;
      matchedB: number;
    }
  | {
      ok: false;
      reason: string;
      matchedA: number;
      matchedB: number;
    };

export function verifyTournamentMatchRoster(
  input: TournamentMatchVerifyInput
): TournamentMatchVerifyResult {
  const setA = new Set(input.rosterA.filter((id) => Number.isInteger(id) && id > 0));
  const setB = new Set(input.rosterB.filter((id) => Number.isInteger(id) && id > 0));

  let aOn0 = 0;
  let aOn1 = 0;
  let bOn0 = 0;
  let bOn1 = 0;

  for (const p of input.matchPlayers) {
    if (p.team === 0) {
      if (setA.has(p.copsUserId)) aOn0 += 1;
      if (setB.has(p.copsUserId)) bOn0 += 1;
    } else if (p.team === 1) {
      if (setA.has(p.copsUserId)) aOn1 += 1;
      if (setB.has(p.copsUserId)) bOn1 += 1;
    }
  }

  const minRequired = Math.max(1, Math.ceil(Math.max(1, input.teamSize) / 2));

  // Option 1: Team A played on side 0, Team B played on side 1
  const option01Valid = aOn0 >= minRequired && bOn1 >= minRequired && aOn0 >= aOn1 && bOn1 >= bOn0;
  // Option 2: Team A played on side 1, Team B played on side 0
  const option10Valid = aOn1 >= minRequired && bOn0 >= minRequired && aOn1 >= aOn0 && bOn0 >= bOn1;

  if (!option01Valid && !option10Valid) {
    const matchedA = Math.max(aOn0, aOn1);
    const matchedB = Math.max(bOn0, bOn1);
    return {
      ok: false,
      matchedA,
      matchedB,
      reason: `Roster check failed: need at least ${minRequired} registered players per team on opposing sides (matched Team A: ${matchedA}, Team B: ${matchedB}).`,
    };
  }

  // Pick the cleaner orientation if both somehow satisfied (e.g., overlapping sub rosters)
  const use01 =
    option01Valid && (!option10Valid || aOn0 + bOn1 >= aOn1 + bOn0);

  const teamASide: 0 | 1 = use01 ? 0 : 1;
  const matchedA = use01 ? aOn0 : aOn1;
  const matchedB = use01 ? bOn1 : bOn0;
  const scoreA = teamASide === 0 ? input.scoreTeam0 : input.scoreTeam1;
  const scoreB = teamASide === 0 ? input.scoreTeam1 : input.scoreTeam0;

  let winnerTeamId: number;
  if (input.winningTeam === teamASide) {
    winnerTeamId = input.teamAId;
  } else if (input.winningTeam === (teamASide === 0 ? 1 : 0)) {
    winnerTeamId = input.teamBId;
  } else if (scoreA !== scoreB) {
    winnerTeamId = scoreA > scoreB ? input.teamAId : input.teamBId;
  } else {
    return {
      ok: false,
      matchedA,
      matchedB,
      reason: 'Match ended in a draw with no winning team determined.',
    };
  }

  return {
    ok: true,
    teamASide,
    scoreA,
    scoreB,
    winnerTeamId,
    matchedA,
    matchedB,
  };
}

/**
 * Match-to-VOD Timestamp Matching & ClipSync JSON Exporter.
 */

export interface VodSessionWindow {
  id: number;
  platform: string;
  streamTitle: string;
  vodUrl: string;
  startedAt: number; // unix seconds
  endedAt: number | null; // unix seconds
}

export interface ClipMatchInput {
  matchId: string;
  mapName: string;
  kills: number;
  deaths: number;
  assists: number;
  won: boolean;
  myScore: number;
  oppScore: number;
  adr: number;
  finalRating: number;
  lobbyAvgMmr: number | null;
  startedAt: number; // unix seconds
  endedAt: number; // unix seconds
}

export interface MatchVodLink {
  sessionId: number;
  platform: string;
  streamTitle: string;
  vodUrl: string;
  deepLinkUrl: string;
  startOffsetSec: number;
  endOffsetSec: number;
  startTimestamp: string;
  endTimestamp: string;
}

export interface ClipSyncClip {
  title: string;
  start: string;
  end: string;
  priority: 'highlight' | 'maybe';
  tags: string[];
  hook_note: string;
}

export interface ClipSyncExportPayload {
  stream_title: string;
  source_url: string;
  clips: ClipSyncClip[];
}

export function formatHms(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const liveMatch = u.pathname.match(/^\/(?:live|embed|shorts)\/([A-Za-z0-9_-]{11})/);
      if (liveMatch) return liveMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

export function buildVodDeepLink(vodUrl: string, platform: string, startOffsetSec: number): string {
  const safeOffset = Math.max(0, Math.floor(startOffsetSec));
  const ytId = extractYouTubeVideoId(vodUrl);
  if (ytId) {
    return `https://youtu.be/${ytId}?t=${safeOffset}`;
  }

  try {
    const parsed = new URL(vodUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return vodUrl;
    }
    if (platform === 'twitch' || parsed.hostname.includes('twitch.tv')) {
      const h = Math.floor(safeOffset / 3600);
      const m = Math.floor((safeOffset % 3600) / 60);
      const s = safeOffset % 60;
      parsed.searchParams.set('t', `${h}h${m}m${s}s`);
      return parsed.toString();
    }
    parsed.searchParams.set('t', String(safeOffset));
    return parsed.toString();
  } catch {
    return vodUrl;
  }
}

export function computeMatchVodOffsets(
  sessionStartedAt: number,
  matchStartedAt: number,
  matchEndedAt: number
): { startOffsetSec: number; endOffsetSec: number } {
  const startOffsetSec = Math.max(0, Math.floor(matchStartedAt - sessionStartedAt) - 10);
  const rawEnd = Math.floor(matchEndedAt - sessionStartedAt) + 10;
  const endOffsetSec = Math.max(startOffsetSec + 10, rawEnd);
  return { startOffsetSec, endOffsetSec };
}

export function findOverlappingVodSession(
  matchStartedAt: number,
  sessions: VodSessionWindow[],
  nowSec = Math.floor(Date.now() / 1000)
): VodSessionWindow | null {
  for (const s of sessions) {
    const endBound = s.endedAt ?? nowSec;
    if (s.startedAt <= matchStartedAt && matchStartedAt <= endBound) {
      return s;
    }
  }
  return null;
}

export function buildMatchVodLink(
  session: VodSessionWindow,
  matchStartedAt: number,
  matchEndedAt: number
): MatchVodLink {
  const { startOffsetSec, endOffsetSec } = computeMatchVodOffsets(
    session.startedAt,
    matchStartedAt,
    matchEndedAt
  );
  return {
    sessionId: session.id,
    platform: session.platform,
    streamTitle: session.streamTitle,
    vodUrl: session.vodUrl,
    deepLinkUrl: buildVodDeepLink(session.vodUrl, session.platform, startOffsetSec),
    startOffsetSec,
    endOffsetSec,
    startTimestamp: formatHms(startOffsetSec),
    endTimestamp: formatHms(endOffsetSec),
  };
}

function slugTag(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'map'
  );
}

export function buildClipSyncExport(options: {
  streamTitle: string;
  sourceUrl: string;
  sessionStartedAt: number;
  matches: ClipMatchInput[];
}): ClipSyncExportPayload {
  const ordered = [...options.matches].sort((a, b) => a.startedAt - b.startedAt);
  const clips: ClipSyncClip[] = ordered.map((m) => {
    const { startOffsetSec, endOffsetSec } = computeMatchVodOffsets(
      options.sessionStartedAt,
      m.startedAt,
      m.endedAt
    );
    const isHighlight = m.finalRating >= 1.3 || m.kills >= 20;
    const tags = [slugTag(m.mapName), m.won ? 'win' : 'loss'];
    if (m.finalRating >= 1.3) tags.push('high-rating');
    if (m.kills >= 20) tags.push('20-bomb');

    const lobbySuffix = m.lobbyAvgMmr ? ` in ${m.lobbyAvgMmr} avg MMR lobby` : '';
    const hookRaw = `${m.kills}K/${m.deaths}D, ${Math.round(m.adr)} ADR, ${m.finalRating.toFixed(2)} C-Ops Rating${lobbySuffix}`;
    const hookNote = hookRaw.length <= 119 ? hookRaw : `${hookRaw.slice(0, 116)}...`;

    return {
      title: `${m.mapName} — ${m.kills}/${m.deaths} (${m.finalRating.toFixed(2)} Rating) ${m.won ? 'W' : 'L'} ${m.myScore}-${m.oppScore}`,
      start: formatHms(startOffsetSec),
      end: formatHms(endOffsetSec),
      priority: isHighlight ? 'highlight' : 'maybe',
      tags,
      hook_note: hookNote,
    };
  });

  return {
    stream_title: options.streamTitle || 'Critical Ops Stream Session',
    source_url: options.sourceUrl,
    clips,
  };
}

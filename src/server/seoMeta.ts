import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  clanMembersIndex,
  clans,
  matches,
  registeredPlayers,
  seasonRecaps,
  tournaments,
} from '../db/schema.ts';
import { formatNumber, getMapName, getRankLabel } from '../lib/constants.ts';
import { buildPlayerSlug, parsePlayerSlug, slugifyEntityName } from '../lib/seoSlugs.ts';
import {
  escapeXml,
  injectSeoMetaIntoHtml,
  REGIONAL_LEADERBOARD_CONFIGS,
  type SeoMetaPayload,
} from '../lib/phase3bHelpers.ts';

interface CachedValue<T> {
  value: T;
  expiresAt: number;
}

const META_CACHE_TTL_MS = 5 * 60_000; // 5 minutes
const SITEMAP_CACHE_TTL_MS = 60 * 60_000; // 1 hour

const metaCache = new Map<string, CachedValue<SeoMetaPayload>>();
let sitemapCache: CachedValue<string> | null = null;

export function getCanonicalBaseUrl(reqHost?: string, reqProto?: string): string {
  if (reqHost) {
    const proto = reqProto === 'https' ? 'https' : 'http';
    return `${proto}://${reqHost}`.replace(/\/+$/, '');
  }
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL' && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  return process.env.NODE_ENV === 'production' ? 'https://copshub.in' : 'http://localhost:3000';
}

function defaultMeta(baseUrl: string, pathname: string): SeoMetaPayload {
  return {
    title: 'Critical Ops Stats Tracker, Player Lookup & Match Archive — CopsHub',
    description:
      'Free Critical Ops stats tracker and C-Ops player lookup. Check ranked MMR, C-Ops Rating, match history, weapon mastery, India & global leaderboards, clans, and live streamers on CopsHub.',
    canonicalUrl: `${baseUrl}${pathname === '/' ? '/' : pathname}`,
    ogImage: `${baseUrl}/pwa-512x512.png`,
    ogType: 'website',
  };
}

/**
 * Strictly PostgreSQL + in-memory cache resolver for dynamic SSR SEO metadata.
 * Never calls C-Ops Public API or touches copsQueue.ts.
 */
export async function resolveSeoMeta(
  pathname: string,
  baseUrl: string
): Promise<SeoMetaPayload> {
  const cleanPath = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const cacheKey = `${baseUrl}|${cleanPath}`;
  const now = Date.now();
  const cached = metaCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  let resolved: SeoMetaPayload = defaultMeta(baseUrl, cleanPath);

  try {
    // 1b. Player profile by slug: /player/<ign-slug>-<copsUserId> or /player/:ign
    const ignMatch = cleanPath.match(/^\/player\/([^/]+)$/);
    if (ignMatch) {
      const rawSlug = ignMatch[1];
      const parsed = parsePlayerSlug(rawSlug);
      const [player] = await db
        .select({
          copsUserId: registeredPlayers.copsUserId,
          username: registeredPlayers.username,
          clanTag: registeredPlayers.clanTag,
          currentMmr: registeredPlayers.currentMmr,
          currentRank: registeredPlayers.currentRank,
          avgCopsRating: registeredPlayers.avgCopsRating,
          isHidden: registeredPlayers.isHidden,
        })
        .from(registeredPlayers)
        .where(
          parsed
            ? eq(registeredPlayers.copsUserId, parsed.copsUserId)
            : eq(registeredPlayers.username, decodeURIComponent(rawSlug).trim())
        )
        .limit(1);

      if (player && !player.isHidden) {
        const canonicalSlug = buildPlayerSlug(player.username, player.copsUserId);
        const displayIgn = player.clanTag ? `[${player.clanTag}] ${player.username}` : player.username;
        const rankLabel = getRankLabel(player.currentRank);
        const ratingPart =
          typeof player.avgCopsRating === 'number'
            ? `${player.avgCopsRating.toFixed(2)} C-Ops Rating`
            : `${formatNumber(player.currentMmr)} MMR`;
        resolved = {
          title: `${displayIgn} Critical Ops Stats, Rank & Match History — CopsHub`,
          description: `View ${displayIgn}'s Critical Ops stats (${rankLabel}, ${ratingPart}), K/D ratio, headshot percentage, and archived ranked matches on CopsHub.`,
          canonicalUrl: `${baseUrl}/player/${canonicalSlug}`,
          ogImage: `${baseUrl}/api/og/player/${player.copsUserId}`,
          ogType: 'profile',
        };
      } else {
        const fallbackIgn = parsed ? parsed.ignSlug : decodeURIComponent(rawSlug).trim();
        resolved = {
          title: `${fallbackIgn} Critical Ops Stats, Rank & Match History — CopsHub`,
          description: `View ${fallbackIgn}'s Critical Ops ranked MMR, C-Ops Rating, match history, and weapon mastery on CopsHub.`,
          canonicalUrl: `${baseUrl}/player/${encodeURIComponent(rawSlug)}`,
          ogImage: `${baseUrl}/pwa-512x512.png`,
          ogType: 'profile',
        };
      }
    }

    // 1. Player profile: /p/:copsUserId(/*)
    const playerMatch = cleanPath.match(/^\/p\/(\d+)(?:\/(matches|arsenal|goals))?$/);
    if (playerMatch) {
      const copsUserId = Number(playerMatch[1]);
      const subTab = playerMatch[2];
      const [player] = await db
        .select({
          username: registeredPlayers.username,
          clanTag: registeredPlayers.clanTag,
          currentMmr: registeredPlayers.currentMmr,
          currentRank: registeredPlayers.currentRank,
          avgCopsRating: registeredPlayers.avgCopsRating,
          regionTag: registeredPlayers.regionTag,
          isHidden: registeredPlayers.isHidden,
        })
        .from(registeredPlayers)
        .where(eq(registeredPlayers.copsUserId, copsUserId))
        .limit(1);

      if (player && !player.isHidden) {
        const displayIgn = player.clanTag ? `[${player.clanTag}] ${player.username}` : player.username;
        const rankLabel = getRankLabel(player.currentRank);
        const ratingPart =
          typeof player.avgCopsRating === 'number'
            ? `, ${player.avgCopsRating.toFixed(2)} C-Ops Rating`
            : '';
        const tabSuffix = subTab ? ` (${subTab[0].toUpperCase()}${subTab.slice(1)})` : '';
        resolved = {
          title: `${displayIgn}${tabSuffix} Critical Ops Stats, MMR & C-Ops Rating | CopsHub`,
          description: `${displayIgn} (${player.regionTag}) Critical Ops profile: ${rankLabel} · ${formatNumber(player.currentMmr)} MMR${ratingPart}. View full match history, arsenal stats, and rank goals.`,
          canonicalUrl: `${baseUrl}/p/${copsUserId}`,
          ogImage: `${baseUrl}/api/og/player/${copsUserId}`,
          ogType: 'profile',
        };
      } else {
        resolved = {
          title: `Player #${copsUserId} — Critical Ops Stats & Match History | CopsHub`,
          description: `View Critical Ops ranked stats, C-Ops Rating, weapon mastery, and archived match scoreboards for Player #${copsUserId}.`,
          canonicalUrl: `${baseUrl}/p/${copsUserId}`,
          ogImage: `${baseUrl}/api/og/player/${copsUserId}`,
          ogType: 'profile',
        };
      }
    }

    // 2. Match detail: /match/:matchId
    const matchRoute = cleanPath.match(/^\/match\/([^/]+)$/);
    if (matchRoute) {
      const matchId = decodeURIComponent(matchRoute[1]);
      const [m] = await db
        .select({
          mapId: matches.mapId,
          scoreTeam0: matches.scoreTeam0,
          scoreTeam1: matches.scoreTeam1,
          gameType: matches.gameType,
          lobbyAvgMmr: matches.lobbyAvgMmr,
        })
        .from(matches)
        .where(eq(matches.id, matchId))
        .limit(1);

      if (m) {
        const mapName = getMapName(m.mapId);
        const scoreStr = `${m.scoreTeam0}-${m.scoreTeam1}`;
        const lobbyPart = m.lobbyAvgMmr ? ` · Avg Lobby ${formatNumber(m.lobbyAvgMmr)} MMR` : '';
        resolved = {
          title: `${mapName} (${scoreStr}) Critical Ops Match Scoreboard & Ratings | CopsHub`,
          description: `Critical Ops ${m.gameType === 1 ? 'Ranked' : 'Casual'} match on ${mapName} (${scoreStr})${lobbyPart}. Full Coalition vs. Breach scoreboard, ADR, K/D/A, and C-Ops Rating breakdown.`,
          canonicalUrl: `${baseUrl}/match/${encodeURIComponent(matchId)}`,
          ogImage: `${baseUrl}/pwa-512x512.png`,
        };
      } else {
        resolved = {
          title: `Match ${matchId.slice(0, 12)} Scoreboard & C-Ops Ratings | CopsHub`,
          description: 'Full Critical Ops Coalition vs. Breach scoreboard, ADR, and C-Ops Rating breakdown.',
          canonicalUrl: `${baseUrl}/match/${encodeURIComponent(matchId)}`,
          ogImage: `${baseUrl}/pwa-512x512.png`,
        };
      }
    }

    // 3. Clan scouting: /clan/:clanId
    const clanRoute = cleanPath.match(/^\/clan\/([^/]+)$/);
    if (clanRoute) {
      const clanId = decodeURIComponent(clanRoute[1]);
      const [c] = await db
        .select({
          id: clans.id,
          tag: clans.tag,
          name: clans.name,
          region: clans.region,
        })
        .from(clans)
        .where(eq(clans.id, clanId))
        .limit(1);

      if (c) {
        const members = await db
          .select({ currentMmr: clanMembersIndex.currentMmr })
          .from(clanMembersIndex)
          .where(eq(clanMembersIndex.clanId, c.id));
        const mmrList = members.map((m) => m.currentMmr).filter((v) => v > 0);
        const avgMmr =
          mmrList.length > 0
            ? Math.round(mmrList.reduce((a, b) => a + b, 0) / mmrList.length)
            : 0;
        resolved = {
          title: `[${c.tag}] ${c.name} — Roster & Pre-Scrim Scouting | CopsHub`,
          description: `[${c.tag}] ${c.name} (${c.region}) Critical Ops clan scouting report: ${members.length} indexed members, ${formatNumber(avgMmr)} avg MMR, map pool win rates, and recent form.`,
          canonicalUrl: `${baseUrl}/clan/${encodeURIComponent(c.id)}`,
          ogImage: `${baseUrl}/pwa-512x512.png`,
        };
      }
    }

    // 4. Regional SEO Leaderboards: /leaderboards/india|sea|eu|na
    const regionalRoute = cleanPath.match(/^\/leaderboards\/(india|sea|eu|na)$/);
    if (regionalRoute) {
      const cfg = REGIONAL_LEADERBOARD_CONFIGS[regionalRoute[1]];
      if (cfg) {
        const regionNames: Record<string, string> = {
          india: 'India',
          sea: 'SEA',
          eu: 'EU',
          na: 'NA',
        };
        const regionLabel = regionNames[regionalRoute[1]] ?? regionalRoute[1].toUpperCase();
        resolved = {
          title: `Critical Ops ${regionLabel} Leaderboard & Top C-Ops Players | CopsHub`,
          description: cfg.seoDescription,
          canonicalUrl: `${baseUrl}/leaderboards/${cfg.slug}`,
          ogImage: `${baseUrl}/pwa-512x512.png`,
        };
      }
    }

    // 5. Tournaments: /tournaments/:slug
    const tourneyRoute = cleanPath.match(/^\/tournaments\/([^/]+)$/);
    if (tourneyRoute) {
      const slug = decodeURIComponent(tourneyRoute[1]);
      const [t] = await db
        .select({
          title: tournaments.title,
          description: tournaments.description,
          teamSize: tournaments.teamSize,
          maxTeams: tournaments.maxTeams,
          status: tournaments.status,
        })
        .from(tournaments)
        .where(eq(tournaments.slug, slug))
        .limit(1);

      if (t) {
        resolved = {
          title: `${t.title} — ${t.teamSize}v${t.teamSize} Bracket & Pick'ems | CopsHub`,
          description:
            t.description ||
            `Follow ${t.title} (${t.maxTeams}-team ${t.teamSize}v${t.teamSize} single-elimination bracket), live match verifications, and community Pick'em rewards.`,
          canonicalUrl: `${baseUrl}/tournaments/${encodeURIComponent(slug)}`,
          ogImage: `${baseUrl}/pwa-512x512.png`,
        };
      }
    }

    // 6. Season Finale Recaps: /seasons/:seasonNumber
    const seasonRoute = cleanPath.match(/^\/seasons\/(\d+)$/);
    if (seasonRoute) {
      const num = Number(seasonRoute[1]);
      const [s] = await db
        .select({ title: seasonRecaps.title, seasonNumber: seasonRecaps.seasonNumber })
        .from(seasonRecaps)
        .where(eq(seasonRecaps.seasonNumber, num))
        .limit(1);

      resolved = {
        title: `${s?.title ?? `Season ${num} Finale Recap`} — Top Players & Meta | CopsHub`,
        description: `Frozen Critical Ops Season ${num} archive featuring Top 10 MMR leaders, highest C-Ops Ratings, top clans, and seasonal map & weapon meta.`,
        canonicalUrl: `${baseUrl}/seasons/${num}`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    }

    // 7. Static section routes
    if (cleanPath === '/leaderboards') {
      resolved = {
        title: 'Critical Ops Leaderboards — Global & Regional MMR Rankings | CopsHub',
        description:
          'Browse live Critical Ops global, India, SEA, EU, and NA ranked leaderboards, top MMR players, and clan rankings on CopsHub.',
        canonicalUrl: `${baseUrl}/leaderboards`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
        ogType: 'website',
      };
    } else if (cleanPath === '/maps') {
      resolved = {
        title: 'Critical Ops Maps — Win Rates, Callouts & Ranked Stats | CopsHub',
        description:
          'Explore Critical Ops ranked map statistics, CT/T side win rates, and top performers on Bureau, Plaza, Raid, Port, and more on CopsHub.',
        canonicalUrl: `${baseUrl}/maps`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
        ogType: 'website',
      };
    } else if (cleanPath.startsWith('/maps/')) {
      const mapSlug = cleanPath.replace('/maps/', '');
      const mapTitle = mapSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      resolved = {
        title: `${mapTitle} Critical Ops Map Stats, Win Rates & Top Players — CopsHub`,
        description: `Aggregated Critical Ops ${mapTitle} ranked win rates, side balance, and top-performing players on CopsHub.`,
        canonicalUrl: `${baseUrl}/maps/${encodeURIComponent(mapSlug)}`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
        ogType: 'website',
      };
    } else if (cleanPath === '/weapons') {
      resolved = {
        title: 'Critical Ops Weapons — Meta Tier List, Pick Rates & K/D Stats | CopsHub',
        description:
          'Compare Critical Ops weapon pick rates, headshot percentages, and ranked meta performance across rifles, SMGs, and snipers on CopsHub.',
        canonicalUrl: `${baseUrl}/weapons`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
        ogType: 'website',
      };
    } else if (cleanPath.startsWith('/weapons/')) {
      const weaponSlug = cleanPath.replace('/weapons/', '');
      const weaponTitle = weaponSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      resolved = {
        title: `${weaponTitle} Critical Ops Stats, Headshot % & Meta Rank — CopsHub`,
        description: `View ${weaponTitle} Critical Ops pick rate, headshot percentage, and top mastery players on CopsHub.`,
        canonicalUrl: `${baseUrl}/weapons/${encodeURIComponent(weaponSlug)}`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
        ogType: 'website',
      };
    } else if (cleanPath === '/meta') {
      resolved = {
        title: 'Critical Ops Weapon & Map Meta — Best Time to Queue | CopsHub',
        description:
          '24-hour regional ranked queue heatmap plus 8-week Critical Ops map balance (Coalition vs. Breach) and weapon kill-share trends.',
        canonicalUrl: `${baseUrl}/meta`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/compare') {
      resolved = {
        title: 'Compare Critical Ops Players Head-to-Head | CopsHub',
        description:
          'Side-by-side comparison of Critical Ops ranked MMR, K/D, win rate, and weapon headshot accuracy.',
        canonicalUrl: `${baseUrl}/compare`,
        ogImage: `${baseUrl}/api/og/compare`,
      };
    } else if (cleanPath === '/creators') {
      resolved = {
        title: 'CopsHub for Critical Ops Creators & Streamers | CopsHub',
        description:
          'Transparent OBS overlays, automated viewer queues, chat bot commands, and live stream challenges for Critical Ops creators.',
        canonicalUrl: `${baseUrl}/creators`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/arena') {
      resolved = {
        title: 'Critical Ops Stream Arena — Predictions, Challenges & Shop | CopsHub',
        description:
          'Back live stream predictions, complete community challenges, and redeem channel points in the CopsHub Arena.',
        canonicalUrl: `${baseUrl}/arena`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/arena/predictions') {
      resolved = {
        title: 'Live Critical Ops Match Predictions | CopsHub Arena',
        description: 'Vote on live ranked match outcomes and earn arena points.',
        canonicalUrl: `${baseUrl}/arena/predictions`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/arena/challenges') {
      resolved = {
        title: 'Critical Ops Stream Challenges | CopsHub Arena',
        description: 'Track and back live in-match Critical Ops creator challenges.',
        canonicalUrl: `${baseUrl}/arena/challenges`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/arena/shop') {
      resolved = {
        title: 'Creator Points Shop | CopsHub Arena',
        description: 'Redeem channel points for priority queue passes, map picks, and custom rewards.',
        canonicalUrl: `${baseUrl}/arena/shop`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/clans') {
      resolved = {
        title: 'Critical Ops Clans Directory | CopsHub',
        description: 'Browse verified Critical Ops clans, average MMR, and active rosters.',
        canonicalUrl: `${baseUrl}/clans`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/lfg') {
      resolved = {
        title: 'Critical Ops LFG & Ranked Party Finder | CopsHub',
        description: 'Find ranked Critical Ops teammates by region, division, and mic availability.',
        canonicalUrl: `${baseUrl}/lfg`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/squads') {
      resolved = {
        title: 'Critical Ops Squads & Scrims | CopsHub',
        description: 'Manage your Critical Ops competitive squad and scrim roster.',
        canonicalUrl: `${baseUrl}/squads`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/meta/weapons') {
      resolved = {
        title: 'Critical Ops Weapon Meta & Pick Rates | CopsHub',
        description: '8-week Critical Ops ranked weapon kill-share, headshot %, and meta shifts.',
        canonicalUrl: `${baseUrl}/meta/weapons`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/meta/maps') {
      resolved = {
        title: 'Critical Ops Map Balance & Win Rates | CopsHub',
        description: '8-week Critical Ops ranked map pick rates and Coalition vs. Breach win rates.',
        canonicalUrl: `${baseUrl}/meta/maps`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath.startsWith('/live/')) {
      const slug = decodeURIComponent(cleanPath.slice('/live/'.length).split('/')[0] || '');
      resolved = {
        title: `${slug} Live Stream & Viewer Queue | CopsHub`,
        description: `Watch ${slug} live on CopsHub, join the viewer queue, and track real-time ranked MMR.`,
        canonicalUrl: `${baseUrl}/live/${encodeURIComponent(slug)}`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/live') {
      resolved = {
        title: 'Live Critical Ops Streamers, Viewer Queues & OBS Overlays | CopsHub',
        description:
          'Watch verified Critical Ops creators live on Twitch, YouTube, and Kick with real-time MMR cards, viewer queues, and stream predictions.',
        canonicalUrl: `${baseUrl}/live`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/tournaments') {
      resolved = {
        title: 'Critical Ops Community Tournaments & Brackets | CopsHub',
        description:
          'Join MMR-seeded Critical Ops community brackets with automatic Match ID verification and Pick\'em point rewards.',
        canonicalUrl: `${baseUrl}/tournaments`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/community/vault') {
      resolved = {
        title: 'Critical Ops Replay Vault & Highlight Clips | CopsHub',
        description:
          'Browse community-submitted Critical Ops match replays, clutches, and highlight clips with full scoreboard links.',
        canonicalUrl: `${baseUrl}/community/vault`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/developers') {
      resolved = {
        title: 'Public Cached API & Embeddable Widgets | CopsHub',
        description:
          'Embed live Critical Ops player cards, clan scouting badges, and regional leaderboards with our free cached public JSON API.',
        canonicalUrl: `${baseUrl}/developers`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/terms') {
      resolved = {
        title: 'Terms & Conditions | CopsHub',
        description:
          'Terms of use, Critical Ops Public API attributions, virtual points policy, and community guidelines for CopsHub.',
        canonicalUrl: `${baseUrl}/terms`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/privacy') {
      resolved = {
        title: 'Privacy Policy | CopsHub',
        description:
          'How CopsHub collects, uses, and protects your data, plus your export and deletion controls.',
        canonicalUrl: `${baseUrl}/privacy`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    } else if (cleanPath === '/servers') {
      resolved = {
        title: 'Critical Ops Game Server Status — Live Regional Nodes | CopsHub',
        description:
          'Check real-time Critical Ops regional game server health across Asia, India, Europe, North America, South America, and Middle East nodes.',
        canonicalUrl: `${baseUrl}/servers`,
        ogImage: `${baseUrl}/pwa-512x512.png`,
      };
    }
  } catch (err) {
    console.warn('resolveSeoMeta fallback:', err instanceof Error ? err.message : err);
  }

  metaCache.set(cacheKey, { value: resolved, expiresAt: now + META_CACHE_TTL_MS });
  if (metaCache.size > 2000) {
    // Evict oldest entries
    const firstKey = metaCache.keys().next().value;
    if (firstKey) metaCache.delete(firstKey);
  }
  return resolved;
}

export async function resolveCanonicalPlayerRedirect(pathname: string): Promise<string | null> {
  const cleanPath = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const match = cleanPath.match(/^\/player\/([^/]+)$/);
  if (!match) return null;
  const parsed = parsePlayerSlug(match[1]);
  if (!parsed) return null;
  try {
    const [player] = await db
      .select({ username: registeredPlayers.username, copsUserId: registeredPlayers.copsUserId })
      .from(registeredPlayers)
      .where(eq(registeredPlayers.copsUserId, parsed.copsUserId))
      .limit(1);
    if (!player) return null;
    const canonicalSlug = buildPlayerSlug(player.username, player.copsUserId);
    if (canonicalSlug !== match[1]) {
      return `/player/${canonicalSlug}`;
    }
  } catch {
    // Ignore DB errors during redirect check
  }
  return null;
}

function buildBreadcrumbJsonLd(pathname: string, meta: SeoMetaPayload, baseUrl: string): string {
  const cleanPath = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const items: Array<{ name: string; item: string }> = [{ name: 'Home', item: `${baseUrl}/` }];

  if (cleanPath.startsWith('/player/') || cleanPath.startsWith('/p/')) {
    items.push({ name: 'Leaderboards', item: `${baseUrl}/leaderboards` });
    items.push({ name: meta.title.split(' Critical Ops')[0] || 'Player', item: meta.canonicalUrl });
  } else if (cleanPath.startsWith('/match/')) {
    items.push({ name: 'Matches', item: `${baseUrl}/leaderboards` });
    items.push({ name: meta.title.split(' — ')[0] || 'Match', item: meta.canonicalUrl });
  } else if (cleanPath.startsWith('/maps/')) {
    items.push({ name: 'Maps', item: `${baseUrl}/maps` });
    items.push({ name: meta.title.split(' Critical Ops')[0] || 'Map', item: meta.canonicalUrl });
  } else if (cleanPath.startsWith('/weapons/')) {
    items.push({ name: 'Weapons', item: `${baseUrl}/weapons` });
    items.push({ name: meta.title.split(' Critical Ops')[0] || 'Weapon', item: meta.canonicalUrl });
  } else if (cleanPath !== '/') {
    items.push({ name: meta.title.split(' — ')[0] || 'Page', item: meta.canonicalUrl });
  }

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((entry, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: entry.name,
      item: entry.item,
    })),
  };

  return `<script type="application/ld+json">${JSON.stringify(schema)}</script>`;
}

let crawlLinksCache: CachedValue<{ players: Array<{ slug: string; username: string }>; matches: string[] }> | null = null;

async function getCrawlLoopLinks(): Promise<{ players: Array<{ slug: string; username: string }>; matches: string[] }> {
  const now = Date.now();
  if (crawlLinksCache && crawlLinksCache.expiresAt > now) {
    return crawlLinksCache.value;
  }
  try {
    const [topPlayers, recentMatches] = await Promise.all([
      db
        .select({ copsUserId: registeredPlayers.copsUserId, username: registeredPlayers.username })
        .from(registeredPlayers)
        .where(eq(registeredPlayers.isHidden, false))
        .orderBy(desc(registeredPlayers.currentMmr))
        .limit(50),
      db.select({ id: matches.id }).from(matches).orderBy(desc(matches.createdAt)).limit(20),
    ]);
    const value = {
      players: topPlayers.map((p) => ({
        slug: buildPlayerSlug(p.username, p.copsUserId),
        username: p.username,
      })),
      matches: recentMatches.map((m) => m.id),
    };
    crawlLinksCache = { value, expiresAt: now + META_CACHE_TTL_MS };
    return value;
  } catch {
    return { players: [], matches: [] };
  }
}

function buildSeoPrerenderHtml(
  meta: SeoMetaPayload,
  crawlLinks: { players: Array<{ slug: string; username: string }>; matches: string[] }
): string {
  const safeTitle = escapeXml(meta.title);
  const safeDesc = escapeXml(meta.description);
  const playerLinks = crawlLinks.players
    .map((p) => `<a href="/player/${escapeXml(p.slug)}">${escapeXml(p.username)}</a>`)
    .join(' ');
  const matchLinks = crawlLinks.matches
    .map((id) => `<a href="/match/${escapeXml(encodeURIComponent(id))}">Match #${escapeXml(id)}</a>`)
    .join(' ');
  return `<main id="seo-prerender" style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;"><h1>${safeTitle}</h1><p>${safeDesc}</p><nav aria-label="CopsHub Directory"><a href="/leaderboards">Critical Ops Leaderboards</a> <a href="/maps">Critical Ops Maps</a> <a href="/weapons">Critical Ops Weapons</a> <a href="/tournaments">Tournaments</a> <a href="/live">Live Streams</a> ${playerLinks} ${matchLinks}</nav></main>`;
}

export async function renderHtmlWithSeoMeta(
  rawHtml: string,
  pathname: string,
  baseUrl: string
): Promise<string> {
  const [meta, crawlLinks] = await Promise.all([resolveSeoMeta(pathname, baseUrl), getCrawlLoopLinks()]);
  const withMeta = injectSeoMetaIntoHtml(rawHtml, meta);
  const breadcrumb = buildBreadcrumbJsonLd(pathname, meta, baseUrl);
  const seoBlock = buildSeoPrerenderHtml(meta, crawlLinks);
  return withMeta
    .replace('</head>', `  ${breadcrumb}\n  </head>`)
    .replace('<div id="root">', `<div id="root">\n      ${seoBlock}`);
}

export function generateRobotsTxt(baseUrl: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /studio',
    'Disallow: /account',
    'Disallow: /overlay',
    'Disallow: /api',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

const SITEMAP_SHARD_SIZE = 25_000;

export async function generateCoreSitemapXml(baseUrl: string): Promise<string> {
  const staticPaths = [
    { loc: '/', changefreq: 'hourly', priority: '1.0' },
    { loc: '/leaderboards', changefreq: 'hourly', priority: '0.95' },
    { loc: '/leaderboards/global', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/community', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/clans', changefreq: 'daily', priority: '0.8' },
    { loc: '/leaderboards/india', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/sea', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/eu', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/na', changefreq: 'hourly', priority: '0.9' },
    { loc: '/maps', changefreq: 'daily', priority: '0.85' },
    { loc: '/weapons', changefreq: 'daily', priority: '0.85' },
    { loc: '/meta', changefreq: 'daily', priority: '0.8' },
    { loc: '/live', changefreq: 'hourly', priority: '0.9' },
    { loc: '/tournaments', changefreq: 'daily', priority: '0.8' },
    { loc: '/servers', changefreq: 'hourly', priority: '0.8' },
    { loc: '/terms', changefreq: 'monthly', priority: '0.4' },
    { loc: '/privacy', changefreq: 'monthly', priority: '0.4' },
  ];
  const urls = staticPaths.map(
    (s) =>
      `  <url><loc>${escapeXml(`${baseUrl}${s.loc}`)}</loc><changefreq>${s.changefreq}</changefreq><priority>${s.priority}</priority></url>`
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export async function generatePlayersSitemapXml(baseUrl: string, page = 1): Promise<string> {
  const offset = Math.max(0, (page - 1) * SITEMAP_SHARD_SIZE);
  const topPlayers = await db
    .select({
      copsUserId: registeredPlayers.copsUserId,
      username: registeredPlayers.username,
      lastSyncedAt: registeredPlayers.lastSyncedAt,
    })
    .from(registeredPlayers)
    .where(eq(registeredPlayers.isHidden, false))
    .orderBy(desc(registeredPlayers.currentMmr))
    .limit(SITEMAP_SHARD_SIZE)
    .offset(offset);

  const urls = topPlayers.map((p) => {
    const slug = buildPlayerSlug(p.username, p.copsUserId);
    const lastmod = p.lastSyncedAt ? `<lastmod>${p.lastSyncedAt.toISOString()}</lastmod>` : '';
    return `  <url><loc>${escapeXml(`${baseUrl}/player/${slug}`)}</loc>${lastmod}<changefreq>daily</changefreq><priority>0.7</priority></url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export async function generateMatchesSitemapXml(baseUrl: string, page = 1): Promise<string> {
  const offset = Math.max(0, (page - 1) * SITEMAP_SHARD_SIZE);
  const recentMatches = await db
    .select({ id: matches.id, createdAt: matches.createdAt })
    .from(matches)
    .orderBy(desc(matches.createdAt))
    .limit(SITEMAP_SHARD_SIZE)
    .offset(offset);

  const urls = recentMatches.map((m) => {
    const lastmod = m.createdAt ? `<lastmod>${m.createdAt.toISOString()}</lastmod>` : '';
    return `  <url><loc>${escapeXml(`${baseUrl}/match/${encodeURIComponent(m.id)}`)}</loc>${lastmod}<changefreq>weekly</changefreq><priority>0.6</priority></url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export async function generateSitemapIndexXml(baseUrl: string): Promise<string> {
  const nowIso = new Date().toISOString();
  const sitemaps = [
    `${baseUrl}/sitemap-core.xml`,
    `${baseUrl}/sitemap-players-1.xml`,
    `${baseUrl}/sitemap-matches-1.xml`,
  ];
  const entries = sitemaps.map(
    (loc) => `  <sitemap>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</sitemapindex>\n`;
}

export async function generateSitemapXml(baseUrl: string): Promise<string> {
  const now = Date.now();
  if (sitemapCache && sitemapCache.expiresAt > now) {
    return sitemapCache.value;
  }

  const staticPaths = [
    { loc: '/', changefreq: 'hourly', priority: '1.0' },
    { loc: '/leaderboards', changefreq: 'hourly', priority: '0.95' },
    { loc: '/leaderboards/global', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/community', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/clans', changefreq: 'daily', priority: '0.8' },
    { loc: '/leaderboards/hall-of-fame', changefreq: 'daily', priority: '0.7' },
    { loc: '/leaderboards/india', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/sea', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/eu', changefreq: 'hourly', priority: '0.9' },
    { loc: '/leaderboards/na', changefreq: 'hourly', priority: '0.9' },
    { loc: '/meta', changefreq: 'daily', priority: '0.8' },
    { loc: '/live', changefreq: 'hourly', priority: '0.9' },
    { loc: '/community/vault', changefreq: 'daily', priority: '0.8' },
    { loc: '/community/squads', changefreq: 'daily', priority: '0.7' },
    { loc: '/community/lfg', changefreq: 'hourly', priority: '0.7' },
    { loc: '/community/predictions', changefreq: 'hourly', priority: '0.7' },
    { loc: '/tournaments', changefreq: 'daily', priority: '0.8' },
    { loc: '/servers', changefreq: 'hourly', priority: '0.8' },
    { loc: '/compare', changefreq: 'weekly', priority: '0.6' },
    { loc: '/tools/standing', changefreq: 'weekly', priority: '0.6' },
    { loc: '/developers', changefreq: 'weekly', priority: '0.6' },
    { loc: '/terms', changefreq: 'monthly', priority: '0.4' },
    { loc: '/privacy', changefreq: 'monthly', priority: '0.4' },
  ];

  const [topPlayers, topClans, tourneys, recaps, recentMatches] = await Promise.all([
    db
      .select({
        copsUserId: registeredPlayers.copsUserId,
        lastSyncedAt: registeredPlayers.lastSyncedAt,
      })
      .from(registeredPlayers)
      .where(eq(registeredPlayers.isHidden, false))
      .orderBy(desc(registeredPlayers.currentMmr))
      .limit(500),
    db
      .select({ id: clans.id, updatedAt: clans.updatedAt })
      .from(clans)
      .orderBy(desc(clans.updatedAt))
      .limit(200),
    db
      .select({ slug: tournaments.slug, createdAt: tournaments.createdAt })
      .from(tournaments)
      .orderBy(desc(tournaments.startsAt))
      .limit(100),
    db
      .select({ seasonNumber: seasonRecaps.seasonNumber, generatedAt: seasonRecaps.generatedAt })
      .from(seasonRecaps)
      .orderBy(desc(seasonRecaps.seasonNumber))
      .limit(50),
    db
      .select({ id: matches.id, createdAt: matches.createdAt })
      .from(matches)
      .orderBy(desc(matches.createdAt))
      .limit(200),
  ]);

  const urls: string[] = [];

  for (const s of staticPaths) {
    urls.push(
      `  <url><loc>${escapeXml(`${baseUrl}${s.loc}`)}</loc><changefreq>${s.changefreq}</changefreq><priority>${s.priority}</priority></url>`
    );
  }

  for (const p of topPlayers) {
    const lastmod = p.lastSyncedAt ? `<lastmod>${p.lastSyncedAt.toISOString()}</lastmod>` : '';
    urls.push(
      `  <url><loc>${escapeXml(`${baseUrl}/p/${p.copsUserId}`)}</loc>${lastmod}<changefreq>daily</changefreq><priority>0.7</priority></url>`
    );
  }

  for (const c of topClans) {
    const lastmod = c.updatedAt ? `<lastmod>${c.updatedAt.toISOString()}</lastmod>` : '';
    urls.push(
      `  <url><loc>${escapeXml(`${baseUrl}/clan/${encodeURIComponent(c.id)}`)}</loc>${lastmod}<changefreq>daily</changefreq><priority>0.6</priority></url>`
    );
  }

  for (const t of tourneys) {
    urls.push(
      `  <url><loc>${escapeXml(`${baseUrl}/tournaments/${encodeURIComponent(t.slug)}`)}</loc><lastmod>${t.createdAt.toISOString()}</lastmod><changefreq>daily</changefreq><priority>0.7</priority></url>`
    );
  }

  for (const r of recaps) {
    urls.push(
      `  <url><loc>${escapeXml(`${baseUrl}/seasons/${r.seasonNumber}`)}</loc><lastmod>${r.generatedAt.toISOString()}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>`
    );
  }

  for (const m of recentMatches) {
    const lastmod = m.createdAt ? `<lastmod>${m.createdAt.toISOString()}</lastmod>` : '';
    urls.push(
      `  <url><loc>${escapeXml(`${baseUrl}/match/${encodeURIComponent(m.id)}`)}</loc>${lastmod}<changefreq>weekly</changefreq><priority>0.6</priority></url>`
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  sitemapCache = { value: xml, expiresAt: now + SITEMAP_CACHE_TTL_MS };
  return xml;
}

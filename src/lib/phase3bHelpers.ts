// Pure, deterministic Phase 3B helpers (HTML escaping, CSV formula sanitization,
// per-IP sliding-window rate limiter, and regional SEO landing config)

// ============================================================================
// 1. HTML Attribute & Text Escaping (SSR Meta Injection)
// ============================================================================

export function escapeHtml(raw: string | null | undefined): string {
  if (!raw) return '';
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(raw: string | null | undefined): string {
  if (!raw) return '';
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Replaces `<title>`, meta description, canonical, og:*, and twitter:* tags
 * inside index.html with strictly HTML-escaped values.
 */
export interface SeoMetaPayload {
  title: string;
  description: string;
  canonicalUrl: string;
  ogImage?: string;
  ogType?: string;
}

export function injectSeoMetaIntoHtml(html: string, meta: SeoMetaPayload): string {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeCanonical = escapeHtml(meta.canonicalUrl);
  const safeImage = meta.ogImage ? escapeHtml(meta.ogImage) : '';
  const safeType = escapeHtml(meta.ogType ?? 'website');

  const metaBlock = [
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDesc}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta property="og:site_name" content="C-Ops Tracker" />`,
    `<meta property="og:type" content="${safeType}" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    ...(safeImage ? [`<meta property="og:image" content="${safeImage}" />`] : []),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    ...(safeImage ? [`<meta name="twitter:image" content="${safeImage}" />`] : []),
  ].join('\n    ');

  // Strip existing managed tags so there are never duplicates
  let stripped = html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name=["']description["'][^>]*\/?>/gi, '')
    .replace(/<link\s+rel=["']canonical["'][^>]*\/?>/gi, '')
    .replace(/<meta\s+property=["']og:(?:title|description|type|url|image|site_name)["'][^>]*\/?>/gi, '')
    .replace(/<meta\s+name=["']twitter:(?:card|title|description|image)["'][^>]*\/?>/gi, '');

  if (/<head[^>]*>/i.test(stripped)) {
    return stripped.replace(/<head([^>]*)>/i, `<head$1>\n    ${metaBlock}`);
  }
  return `${metaBlock}\n${stripped}`;
}

// ============================================================================
// 2. CSV Formula-Injection Sanitizer & Serializer
// ============================================================================

const DANGEROUS_CSV_PREFIX = /^[\t\r\n ]*[=+\-@]/;

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Neutralize formula injection (also catches leading whitespace/tab before =, +, -, @)
  if (DANGEROUS_CSV_PREFIX.test(str)) {
    str = `'${str}`;
  }
  // Standard RFC 4180 quoting
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines: string[] = [headers.map(sanitizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCsvCell).join(','));
  }
  return lines.join('\r\n');
}

export function sanitizeDownloadFilename(raw: string, fallback = 'player'): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

// ============================================================================
// 3. Per-IP Sliding-Window Rate Limiter (Public Cached API)
// ============================================================================

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
}

export class IpRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;

  constructor(limit = 60, windowMs = 60_000) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  check(ipKey: string, nowMs = Date.now()): RateLimitCheckResult {
    const key = ipKey.trim() || 'unknown';
    const cutoff = nowMs - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.limit) {
      const oldest = active[0] ?? nowMs;
      const resetAtMs = oldest + this.windowMs;
      const retryAfterSec = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
      this.buckets.set(key, active);
      return {
        allowed: false,
        limit: this.limit,
        remaining: 0,
        resetAtMs,
        retryAfterSec,
      };
    }

    active.push(nowMs);
    this.buckets.set(key, active);

    // Opportunistic memory hygiene if map grows large
    if (this.buckets.size > 5000) {
      for (const [k, list] of this.buckets.entries()) {
        if (list.length === 0 || list[list.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      limit: this.limit,
      remaining: Math.max(0, this.limit - active.length),
      resetAtMs: (active[0] ?? nowMs) + this.windowMs,
      retryAfterSec: 0,
    };
  }
}

// ============================================================================
// 4. Regional Leaderboard SEO Landing Configurations
// ============================================================================

export interface RegionalLeaderboardConfig {
  slug: 'india' | 'sea' | 'eu' | 'na';
  regionCode: string;
  label: string;
  h1: string;
  seoTitle: string;
  seoDescription: string;
}

export const REGIONAL_LEADERBOARD_CONFIGS: Record<string, RegionalLeaderboardConfig> = {
  india: {
    slug: 'india',
    regionCode: 'IN',
    label: 'India (IN)',
    h1: 'Critical Ops India Leaderboard',
    seoTitle: 'Critical Ops India Leaderboard — Top IN Ranked Players & MMR | C-Ops Tracker',
    seoDescription:
      'Live Critical Ops India (IN) ranked leaderboard featuring top verified players, weekly MMR climbers, C-Ops Ratings, and clan standings.',
  },
  sea: {
    slug: 'sea',
    regionCode: 'SG',
    label: 'Southeast Asia (SG / SEA)',
    h1: 'Critical Ops SEA Leaderboard',
    seoTitle: 'Critical Ops SEA Leaderboard — Top Southeast Asia Players & MMR | C-Ops Tracker',
    seoDescription:
      'Track top Critical Ops Southeast Asia (SG/SEA) players, weekly MMR gainers, C-Ops Ratings, and competitive clans.',
  },
  eu: {
    slug: 'eu',
    regionCode: 'EU',
    label: 'Europe (EU)',
    h1: 'Critical Ops Europe Leaderboard',
    seoTitle: 'Critical Ops Europe Leaderboard — Top EU Ranked Players & MMR | C-Ops Tracker',
    seoDescription:
      'Explore top Critical Ops Europe (EU) ranked players, seasonal MMR leaders, C-Ops Ratings, and pre-scrim clan rosters.',
  },
  na: {
    slug: 'na',
    regionCode: 'NA',
    label: 'North America (NA)',
    h1: 'Critical Ops North America Leaderboard',
    seoTitle: 'Critical Ops NA Leaderboard — Top North America Players & MMR | C-Ops Tracker',
    seoDescription:
      'Browse top Critical Ops North America (NA) ranked players, weekly MMR climbers, C-Ops Ratings, and clan standings.',
  },
};

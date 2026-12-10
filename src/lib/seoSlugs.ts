/**
 * Programmatic SEO slug helpers for CopsHub.
 * Normalizes Critical Ops IGNs (including Unicode/special chars) to ASCII slugs
 * paired with a stable numeric copsUserId so IGN renames never break links.
 */

export function slugifyIgn(ign: string): string {
  const normalized = ign
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return normalized || 'player';
}

export function buildPlayerSlug(ign: string, copsUserId: number): string {
  return `${slugifyIgn(ign)}-${copsUserId}`;
}

export function parsePlayerSlug(slug: string): { ignSlug: string; copsUserId: number } | null {
  const trimmed = decodeURIComponent(slug).trim();
  const match = trimmed.match(/^(.*)-(\d+)$/);
  if (!match) return null;
  const copsUserId = Number(match[2]);
  if (!Number.isSafeInteger(copsUserId) || copsUserId <= 0) return null;
  return {
    ignSlug: match[1] || 'player',
    copsUserId,
  };
}

export function slugifyEntityName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

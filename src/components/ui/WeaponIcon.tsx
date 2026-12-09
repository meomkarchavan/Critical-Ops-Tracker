import { Crosshair } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/src/lib/cn';

const WEAPON_SLUGS = new Set([
  'ak47',
  'aug',
  'c4',
  'deagle',
  'fp6',
  'grenade_flashbang',
  'grenade_frag',
  'grenade_smoke',
  'gsr1911',
  'hk417',
  'knife_balisong',
  'knife_default',
  'knife_karambit',
  'knife_kukri',
  'knife_remix',
  'knife_tacticalaxe',
  'knife_tactool',
  'm14',
  'm1887',
  'm4',
  'mp5',
  'mp7',
  'mpx',
  'mr96',
  'mtx',
  'p250',
  'p90',
  'sa58',
  'sg551',
  'super90',
  'svd',
  'trg22',
  'uratio',
  'vector',
  'xd45',
]);

const ALIASES: Record<string, string> = {
  ak47: 'ak47',
  gsr1911: 'gsr1911',
  uratio: 'uratio',
  sa58: 'sa58',
  hk417: 'hk417',
  sg551: 'sg551',
  trg22: 'trg22',
  xd45: 'xd45',
  m1887: 'm1887',
  super90: 'super90',
  deserteagle: 'deagle',
  deagle: 'deagle',
  frag: 'grenade_frag',
  fraggrenade: 'grenade_frag',
  flashbang: 'grenade_flashbang',
  smoke: 'grenade_smoke',
  smokegrenade: 'grenade_smoke',
  knife: 'knife_default',
  karambit: 'knife_karambit',
  balisong: 'knife_balisong',
  kukri: 'knife_kukri',
  remix: 'knife_remix',
  tacticalaxe: 'knife_tacticalaxe',
  tactool: 'knife_tactool',
};

function resolveWeaponSlug(name: string): string | null {
  const norm = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (ALIASES[norm]) return ALIASES[norm];
  if (WEAPON_SLUGS.has(norm)) return norm;
  return null;
}

export interface WeaponIconProps {
  name: string;
  className?: string;
}

export function WeaponIcon({ name, className }: WeaponIconProps) {
  const [failed, setFailed] = useState(false);
  const slug = resolveWeaponSlug(name);

  if (!slug || failed) {
    return (
      <Crosshair
        aria-hidden="true"
        className={cn('size-4 shrink-0 text-ink-2', className)}
      />
    );
  }

  return (
    <img
      src={`/assets/weapons/c-ops_mediaKit_weaponSilhouettes_${slug}.png`}
      alt={name}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('weapon-silhouette shrink-0 object-contain', className)}
    />
  );
}

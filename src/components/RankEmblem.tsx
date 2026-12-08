import { useId } from 'react';
import { getRankLabel } from '../lib/constants';

export type RankTierKey =
  | 'unranked'
  | 'iron'
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'master'
  | 'spec_ops'
  | 'elite_ops';

export function resolveRankTierKey(
  rank: number,
  placementMatchesLeft = 0,
  globalPosition = 0
): RankTierKey {
  if (globalPosition > 0) return 'elite_ops';
  if (rank <= 0 || placementMatchesLeft > 0) return 'unranked';
  switch (rank) {
    case 1:
      return 'iron';
    case 2:
      return 'bronze';
    case 3:
      return 'silver';
    case 4:
      return 'gold';
    case 5:
      return 'platinum';
    case 6:
      return 'diamond';
    case 7:
      return 'master';
    case 8:
      return 'spec_ops';
    case 9:
      return 'elite_ops';
    case 10:
      return 'master';
    case 11:
      return 'spec_ops';
    default:
      return 'elite_ops';
  }
}

interface HexPalette {
  topRight: string;
  right: string;
  bottomRight: string;
  bottomLeft: string;
  left: string;
  topLeft: string;
  innerRingOuter: string;
  innerRingInner: string;
  core: string;
}

const HEX_PALETTES: Record<RankTierKey, HexPalette> = {
  unranked: {
    topRight: '#C4C0BE',
    right: '#8F8986',
    bottomRight: '#57504E',
    bottomLeft: '#4A4341',
    left: '#6E6866',
    topLeft: '#7B7573',
    innerRingOuter: '#5E6066',
    innerRingInner: '#363A42',
    core: '#141B22',
  },
  iron: {
    topRight: '#B8B3B0',
    right: '#7D7875',
    bottomRight: '#4B4543',
    bottomLeft: '#3E3937',
    left: '#625D5B',
    topLeft: '#736D6B',
    innerRingOuter: '#666970',
    innerRingInner: '#3E424B',
    core: '#141B22',
  },
  bronze: {
    topRight: '#FFE9C6',
    right: '#F2AE79',
    bottomRight: '#7A341C',
    bottomLeft: '#5B2210',
    left: '#A54E2F',
    topLeft: '#B96A46',
    innerRingOuter: '#A7845A',
    innerRingInner: '#6E4E2E',
    core: '#141B22',
  },
  silver: {
    topRight: '#F5F7FA',
    right: '#B8BEC7',
    bottomRight: '#5C6068',
    bottomLeft: '#4C5058',
    left: '#80858F',
    topLeft: '#9DA3AD',
    innerRingOuter: '#B8C2CC',
    innerRingInner: '#6D7682',
    core: '#141B22',
  },
  gold: {
    topRight: '#FFF7CE',
    right: '#F9D677',
    bottomRight: '#8E561B',
    bottomLeft: '#64380C',
    left: '#B47933',
    topLeft: '#D6A34B',
    innerRingOuter: '#F4CE6A',
    innerRingInner: '#8E5A1A',
    core: '#141B22',
  },
  platinum: {
    topRight: '#F4FBFF',
    right: '#9CC0D4',
    bottomRight: '#3B4D5C',
    bottomLeft: '#2B3A47',
    left: '#627C91',
    topLeft: '#7895AB',
    innerRingOuter: '#D9AE73',
    innerRingInner: '#8E6B3A',
    core: '#131A22',
  },
  diamond: {
    topRight: '#F0FDFF',
    right: '#B8F2FF',
    bottomRight: '#554A8A',
    bottomLeft: '#473D7A',
    left: '#7E7FB8',
    topLeft: '#A5D4F0',
    innerRingOuter: '#9FD6D6',
    innerRingInner: '#548296',
    core: '#131A22',
  },
  master: {
    topRight: '#F3F1FF',
    right: '#DDD9FA',
    bottomRight: '#6E5AA8',
    bottomLeft: '#5E4B94',
    left: '#9385C9',
    topLeft: '#CBC6F0',
    innerRingOuter: '#D17A6C',
    innerRingInner: '#8C4339',
    core: '#141A22',
  },
  spec_ops: {
    topRight: '#F4F2FF',
    right: '#D4D0F7',
    bottomRight: '#554699',
    bottomLeft: '#433482',
    left: '#6A5BB3',
    topLeft: '#877CE0',
    innerRingOuter: '#EE2CE3',
    innerRingInner: '#9E1299',
    core: '#131922',
  },
  elite_ops: {
    topRight: '#FFD6F7',
    right: '#F7A3E8',
    bottomRight: '#8A227C',
    bottomLeft: '#6B1760',
    left: '#9A2E8C',
    topLeft: '#DF4BC8',
    innerRingOuter: '#F045D7',
    innerRingInner: '#7E1B70',
    core: '#141922',
  },
};

function BeveledChevron({
  y,
  light,
  mid,
  dark,
}: {
  y: number;
  light: string;
  mid: string;
  dark: string;
}) {
  return (
    <g transform={`translate(0, ${y})`}>
      {/* Left wing top highlight */}
      <polygon points="34,0 50,10 50,15 34,6" fill={light} />
      {/* Left wing bottom shadow */}
      <polygon points="34,6 50,15 50,19 34,9" fill={dark} />
      {/* Right wing top mid */}
      <polygon points="66,0 50,10 50,15 66,6" fill={mid} />
      {/* Right wing bottom dark */}
      <polygon points="66,6 50,15 50,19 66,9" fill={dark} />
    </g>
  );
}

function FacetedGoldStar({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const innerR = r * 0.4;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const angle = (-90 + i * 36) * (Math.PI / 180);
    const rad = i % 2 === 0 ? r : innerR;
    pts.push([cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad]);
  }

  const facetFills = [
    '#FFF5C2',
    '#E8B454',
    '#FFF1B5',
    '#C4852B',
    '#F5CB69',
    '#733410',
    '#E6B152',
    '#B87424',
    '#8C4416',
    '#FFF8D4',
  ];

  return (
    <g>
      {pts.map((pt, idx) => {
        const next = pts[(idx + 1) % pts.length];
        return (
          <polygon
            key={idx}
            points={`${cx},${cy} ${pt[0].toFixed(2)},${pt[1].toFixed(2)} ${next[0].toFixed(2)},${next[1].toFixed(2)}`}
            fill={facetFills[idx]}
          />
        );
      })}
    </g>
  );
}

function GoldenWingsCrest({ yOffset = 0 }: { yOffset?: number }) {
  return (
    <g transform={`translate(0, ${yOffset})`}>
      {/* Left wing tiers */}
      <polygon points="2,74 37,74 44,83 12,83" fill="#FFF3BD" />
      <polygon points="12,83 44,83 42,87 16,87" fill="#B57528" />
      <polygon points="10,85 38,85 43,92 18,92" fill="#F2C86E" />
      <polygon points="18,92 43,92 41,96 22,96" fill="#9E5E1A" />
      <polygon points="20,95 40,95 44,102 27,102" fill="#DEAC52" />

      {/* Right wing tiers */}
      <polygon points="98,74 63,74 56,83 88,83" fill="#F2CA74" />
      <polygon points="88,83 56,83 58,87 84,87" fill="#9E5E1A" />
      <polygon points="90,85 62,85 57,92 82,92" fill="#E3B358" />
      <polygon points="82,92 57,92 59,96 78,96" fill="#854B12" />
      <polygon points="80,95 60,95 56,102 73,102" fill="#C9923A" />

      {/* Center faceted diamond emblem */}
      <polygon points="50,66 41,85 50,85" fill="#FFF6C9" />
      <polygon points="50,66 59,85 50,85" fill="#E3B154" />
      <polygon points="41,85 50,104 50,85" fill="#C78A32" />
      <polygon points="59,85 50,104 50,85" fill="#8A4B16" />
    </g>
  );
}

interface RankEmblemProps {
  rank: number;
  placementMatchesLeft?: number;
  globalPosition?: number;
  size?: number;
  className?: string;
}

export function RankEmblem({
  rank,
  placementMatchesLeft = 0,
  globalPosition = 0,
  size = 28,
  className = '',
}: RankEmblemProps) {
  const uid = useId();
  const tier = resolveRankTierKey(rank, placementMatchesLeft, globalPosition);
  const p = HEX_PALETTES[tier];
  const label = getRankLabel(rank, placementMatchesLeft);

  const hasWings = tier === 'spec_ops' || tier === 'elite_ops';
  const viewBox = hasWings ? '0 0 100 108' : '0 0 100 104';

  // Hexagon geometry: outer radius ~46, bevel thickness ~11
  // Outer vertices (pointy-top)
  const o0 = '50,4';
  const o1 = '90,27';
  const o2 = '90,73';
  const o3 = '50,96';
  const o4 = '10,73';
  const o5 = '10,27';

  // Inner bevel vertices
  const i0 = '50,16';
  const i1 = '79,33';
  const i2 = '79,67';
  const i3 = '50,84';
  const i4 = '21,67';
  const i5 = '21,33';

  return (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
      role="img"
      aria-label={
        tier === 'elite_ops' && globalPosition > 0
          ? `Elite Ops #${globalPosition}`
          : label
      }
      className={`inline-block shrink-0 select-none ${className}`}
    >
      <defs>
        <pattern
          id={`ribbon-${uid}`}
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
        >
          <rect width="8" height="8" fill="#1F242B" />
          <path d="M0 4 L4 0 L8 4 M0 8 L4 4 L8 8" stroke="#2B313B" strokeWidth="1" fill="none" />
        </pattern>
      </defs>

      {/* Outer 6-facet beveled hexagon */}
      <polygon points={`${o0} ${o1} ${i1} ${i0}`} fill={p.topRight} />
      <polygon points={`${o1} ${o2} ${i2} ${i1}`} fill={p.right} />
      <polygon points={`${o2} ${o3} ${i3} ${i2}`} fill={p.bottomRight} />
      <polygon points={`${o3} ${o4} ${i4} ${i3}`} fill={p.bottomLeft} />
      <polygon points={`${o4} ${o5} ${i5} ${i4}`} fill={p.left} />
      <polygon points={`${o5} ${o0} ${i0} ${i5}`} fill={p.topLeft} />

      {/* Dark recessed bevel gap */}
      <polygon points={`${i0} ${i1} ${i2} ${i3} ${i4} ${i5}`} fill="#0D1218" />

      {/* Inner metallic/accent hex ring */}
      <polygon
        points="50,19 76,34 76,66 50,81 24,66 24,34"
        fill="none"
        stroke={p.innerRingOuter}
        strokeWidth="3.2"
      />
      <polygon
        points="50,22.5 73,36 73,64 50,77.5 27,64 27,36"
        fill={p.core}
        stroke={p.innerRingInner}
        strokeWidth="1.4"
      />

      {/* Tier-specific center insignia */}
      {tier === 'bronze' && (
        <BeveledChevron y={43} light="#FFF0D6" mid="#DE8B57" dark="#6B2B14" />
      )}

      {tier === 'silver' && (
        <>
          <BeveledChevron y={35} light="#FFFFFF" mid="#BFC6CF" dark="#59606B" />
          <BeveledChevron y={50} light="#FFFFFF" mid="#BFC6CF" dark="#59606B" />
        </>
      )}

      {tier === 'gold' && (
        <>
          <BeveledChevron y={29} light="#FFF9D6" mid="#F4C55B" dark="#7D4912" />
          <BeveledChevron y={42} light="#FFF9D6" mid="#F4C55B" dark="#7D4912" />
          <BeveledChevron y={55} light="#FFF9D6" mid="#F4C55B" dark="#7D4912" />
        </>
      )}

      {tier === 'platinum' && (
        <g>
          {/* Single faceted platinum crystal bar */}
          <polygon points="50,31 57,36 57,64 50,69 43,64 43,36" fill="#6F8A9E" />
          <polygon points="50,31 57,36 53,39 50,36" fill="#F2FBFF" />
          <polygon points="46,37 54,37 54,63 46,63" fill="#E3F2FA" />
          <polygon points="54,37 57,36 57,64 54,63" fill="#A5C3D6" />
          <polygon points="43,64 46,63 54,63 50,69" fill="#475D6E" />
        </g>
      )}

      {tier === 'diamond' && (
        <g>
          {/* Left faceted diamond pillar */}
          <polygon points="34,40 46,33 46,67 34,60" fill="#7D7CB8" />
          <polygon points="38,41 44,37 44,63 38,59" fill="#E6FBFF" />
          <polygon points="34,40 38,41 38,59 34,60" fill="#A8B5E0" />
          <polygon points="34,60 38,59 44,63 46,67" fill="#504A8A" />
          {/* Right faceted diamond pillar */}
          <polygon points="66,40 54,33 54,67 66,60" fill="#7D7CB8" />
          <polygon points="56,37 62,41 62,59 56,63" fill="#E6FBFF" />
          <polygon points="62,41 66,40 66,60 62,59" fill="#BCEFFF" />
          <polygon points="54,67 56,63 62,59 66,60" fill="#504A8A" />
        </g>
      )}

      {tier === 'master' && <FacetedGoldStar cx={50} cy={50} r={21} />}

      {tier === 'spec_ops' && (
        <>
          <FacetedGoldStar cx={50} cy={47} r={19.5} />
          <GoldenWingsCrest yOffset={2} />
        </>
      )}

      {tier === 'elite_ops' && (
        <>
          {/* Vertical ribbon banner with gold top bar & gold twin side borders */}
          <rect x="26" y="4" width="48" height="78" fill={`url(#ribbon-${uid})`} />
          <rect x="26" y="4" width="6.5" height="78" fill="#E3A512" />
          <rect x="67.5" y="4" width="6.5" height="78" fill="#E3A512" />
          <line x1="30" y1="4" x2="30" y2="82" stroke="#996408" strokeWidth="1" />
          <line x1="70" y1="4" x2="70" y2="82" stroke="#996408" strokeWidth="1" />
          {/* Top gold clasp bar */}
          <rect x="20" y="1" width="60" height="4.5" rx="1" fill="#FFF1B8" />
          <rect x="20" y="3.5" width="60" height="2" fill="#B87A1E" />

          <FacetedGoldStar cx={50} cy={27} r={18} />

          {/* Live global position number on Elite Ops ribbon */}
          <text
            x="50"
            y="64"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
            fontWeight="700"
            fontSize={globalPosition >= 100 ? '14' : globalPosition >= 10 ? '17' : '19'}
          >
            {globalPosition > 0 ? String(globalPosition) : 'EO'}
          </text>

          <GoldenWingsCrest yOffset={3} />
        </>
      )}
    </svg>
  );
}

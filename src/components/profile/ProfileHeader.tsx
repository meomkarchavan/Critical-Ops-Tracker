import {
  Bell,
  BellRing,
  Check,
  Copy,
  Download,
  ExternalLink,
  Flame,
  GitCompare,
  Radio,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Tv,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import {
  ACCOUNT_AGE_LABELS,
  CLAN_RANK_LABELS,
  formatDecimal,
  formatIsoDate,
  formatNumber,
  getRankAccentClass,
  getRankLabel,
} from '../../lib/constants';
import {
  fetchMyFollows,
  fetchPublicStreamerByPlayerId,
  followPlayerApi,
  unfollowPlayerApi,
  type PlayerInsightsResponse,
  type PublicStreamerLinks,
} from '../../lib/hubApi';
import { useI18n } from '../../lib/i18n';
import type { Profile } from '../../lib/types';
import { RankEmblem } from '../RankEmblem';

interface ProfileHeaderProps {
  profile: Profile;
  overviewInsights: PlayerInsightsResponse | null;
  syncing: boolean;
  onManualSync: () => void;
  onNotify: (msg: string) => void;
}

export function ProfileHeader({
  profile,
  overviewInsights,
  syncing,
  onManualSync,
  onNotify,
}: ProfileHeaderProps) {
  const { firebaseUser, getIdToken, signInWithGoogle } = useAuth();
  const { t } = useI18n();
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [streamerLinks, setStreamerLinks] = useState<PublicStreamerLinks | null>(null);

  const userId = profile.basic_info.user_id;

  useEffect(() => {
    let active = true;
    fetchPublicStreamerByPlayerId(userId)
      .then((data) => {
        if (active) setStreamerLinks(data);
      })
      .catch(() => {
        if (active) setStreamerLinks(null);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    let active = true;
    if (!firebaseUser) {
      setIsFollowing(false);
      return;
    }
    (async () => {
      const token = await getIdToken();
      if (!token || !active) return;
      try {
        const res = await fetchMyFollows(token);
        if (active) {
          setIsFollowing(res.follows.some((f) => f.targetCopsUserId === userId));
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, [firebaseUser, getIdToken, userId]);

  const handleToggleFollow = async () => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    setFollowBusy(true);
    try {
      if (isFollowing) {
        await unfollowPlayerApi(token, userId);
        setIsFollowing(false);
        onNotify(`Unfollowed ${profile.basic_info.name}.`);
      } else {
        await followPlayerApi(token, userId);
        setIsFollowing(true);
        onNotify(`Following ${profile.basic_info.name} — alerts enabled for rank-ups, peak MMR & streams.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update follow status.');
    } finally {
      setFollowBusy(false);
    }
  };
  const levelInfo = profile.basic_info.player_level;
  const xpPct =
    levelInfo.next_level_xp > 0
      ? Math.min(100, Math.round((levelInfo.current_xp / levelInfo.next_level_xp) * 100))
      : 0;

  const ratingOverview = overviewInsights?.ratingOverview ?? null;
  const streaks = overviewInsights?.goalsProgress?.streaks ?? null;
  const bioUrl = `${window.location.origin}/p/${userId}`;
  const badgeUrl = `${window.location.origin}/api/badge/${userId}.svg`;

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(`Copied ${label}.`);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const downloadShareCard = (format: 'story' | 'card') => {
    const width = format === 'story' ? 1080 : 1200;
    const height = format === 'story' ? 1920 : 630;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#0A0D12');
    bg.addColorStop(1, '#141B26');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, 0, width, 12);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, width - 96, height - 96);

    const padX = 92;
    let y = format === 'story' ? 170 : 128;

    ctx.fillStyle = '#F59E0B';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(
      format === 'story' ? 'C-OPS TRACKER · SEASON WRAPPED' : 'C-OPS TRACKER · PROFILE CARD',
      padX,
      y
    );

    y += format === 'story' ? 105 : 74;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${format === 'story' ? 84 : 64}px system-ui, sans-serif`;
    const tag = profile.clan?.basic_info?.tag ? `[${profile.clan.basic_info.tag}] ` : '';
    ctx.fillText(`${tag}${profile.basic_info.name}`.slice(0, 22), padX, y);

    y += 52;
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 32px monospace';
    const rankStr = getRankLabel(
      profile.stats.ranked.rank,
      profile.stats.ranked.placement_matches_left
    );
    ctx.fillText(
      `${rankStr}  ·  ${formatNumber(profile.stats.ranked.mmr)} MMR  ·  Level ${levelInfo.level}`,
      padX,
      y
    );

    const wrapped = overviewInsights?.wrapped;
    const metrics: Array<[string, string]> = [
      ['WIN / LOSS', `${profile.stats.ranked.wins}W / ${profile.stats.ranked.losses}L`],
      ['C-OPS RATING', ratingOverview?.avgCopsRating != null ? formatDecimal(ratingOverview.avgCopsRating, 2) : '—'],
      ['TOP WEAPON', wrapped?.topWeapon ?? '—'],
      ['HIGHEST KILLS', wrapped ? `${wrapped.highestKillGame} Kills` : '—'],
      ['BEST STREAK', wrapped ? `${wrapped.longestWinStreak} Wins` : '—'],
      ['RELIABILITY', overviewInsights ? `${overviewInsights.reliability.score}%` : '—'],
    ];

    const cols = format === 'story' ? 2 : 3;
    const boxW = Math.floor((width - padX * 2 - (cols - 1) * 28) / cols);
    const boxH = format === 'story' ? 210 : 132;
    const startY = format === 'story' ? 460 : 300;

    metrics.forEach(([label, val], idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = padX + col * (boxW + 28);
      const by = startY + row * (boxH + 28);

      ctx.fillStyle = '#121720';
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.fillText(label, bx + 28, by + 50);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold ${format === 'story' ? 46 : 34}px monospace`;
      ctx.fillText(val.slice(0, 16), bx + 28, by + (format === 'story' ? 132 : 98));
    });

    ctx.fillStyle = '#64748B';
    ctx.font = '600 24px monospace';
    ctx.fillText(`c-ops-tracker · /p/${userId}`, padX, height - 84);

    const link = document.createElement('a');
    link.download = `cops-tracker-${profile.basic_info.name}-${format}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    onNotify(
      `Downloaded ${format === 'story' ? 'Instagram Story (1080x1920)' : 'Share Card (1200x630)'}.`
    );
  };

  const tabClass = ({ isActive }: { isActive: boolean }) =>
    `relative py-3 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
      isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
    }`;

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#121720]">
      <div className="p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          {/* Identity & Level */}
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {profile.clan?.basic_info?.tag && (
                <Link
                  to={`/clan/${encodeURIComponent(
                    profile.clan.basic_info.id
                      ? String(profile.clan.basic_info.id)
                      : profile.clan.basic_info.tag
                  )}`}
                  className="font-mono text-lg font-semibold text-amber-400 hover:text-amber-300 transition-colors"
                >
                  [{profile.clan.basic_info.tag}]
                </Link>
              )}
              <h1 className="font-display text-4xl font-bold tracking-tight text-white">
                {profile.basic_info.name}
              </h1>
              {overviewInsights?.player?.isVerified && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified
                </span>
              )}
              {profile.ban && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-400">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Restriction Active
                </span>
              )}
              {streamerLinks && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {streamerLinks.isLive && (
                    <Link
                      to="/live"
                      className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-300 hover:bg-red-500/25 transition-colors"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-red-400 animate-pulse" />
                      LIVE NOW · Watch
                    </Link>
                  )}
                  {(() => {
                    const platforms = [
                      {
                        id: 'youtube',
                        url: streamerLinks.youtubeUrl,
                        label: 'YouTube',
                        icon: <Youtube className="h-3 w-3 text-red-400" />,
                        style: 'border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/20',
                        primaryStyle: 'border-red-500/45 bg-red-500/20 text-red-200 ring-1 ring-red-500/30',
                      },
                      {
                        id: 'twitch',
                        url: streamerLinks.twitchUrl,
                        label: 'Twitch',
                        icon: <Tv className="h-3 w-3 text-purple-400" />,
                        style: 'border-purple-500/25 bg-purple-500/10 text-purple-300 hover:bg-purple-500/20',
                        primaryStyle: 'border-purple-500/45 bg-purple-500/20 text-purple-200 ring-1 ring-purple-500/30',
                      },
                      {
                        id: 'kick',
                        url: streamerLinks.kickUrl,
                        label: 'Kick',
                        icon: <Radio className="h-3 w-3 text-emerald-400" />,
                        style: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20',
                        primaryStyle: 'border-emerald-500/45 bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/30',
                      },
                      {
                        id: 'custom',
                        url: streamerLinks.customStreamUrl,
                        label: 'Stream',
                        icon: <ExternalLink className="h-3 w-3 text-slate-400" />,
                        style: 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]',
                        primaryStyle: 'border-amber-500/40 bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/30',
                      },
                    ].filter((p): p is typeof p & { url: string } => Boolean(p.url));

                    const primaryId = streamerLinks.primaryPlatform ?? 'youtube';
                    platforms.sort((a, b) => (a.id === primaryId ? -1 : b.id === primaryId ? 1 : 0));

                    return platforms.map((p) => (
                      <a
                        key={p.id}
                        href={p.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                          p.id === primaryId ? p.primaryStyle : p.style
                        }`}
                      >
                        {p.icon}
                        {p.label}
                      </a>
                    ));
                  })()}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <span className="font-mono tabular-nums">ID {userId}</span>
              <span aria-hidden="true">·</span>
              <span>
                {ACCOUNT_AGE_LABELS[profile.basic_info.user_type] ?? 'Active Account'}
              </span>
              {profile.clan?.basic_info?.name && (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    to={`/clan/${encodeURIComponent(
                      profile.clan.basic_info.id
                        ? String(profile.clan.basic_info.id)
                        : profile.clan.basic_info.tag
                    )}`}
                    className="inline-flex items-center gap-1 text-slate-300 hover:text-amber-400 transition-colors"
                  >
                    <Users className="h-3 w-3 text-slate-500" />
                    {profile.clan.basic_info.name}
                    {typeof profile.clan.member_rank === 'number' &&
                      CLAN_RANK_LABELS[profile.clan.member_rank] &&
                      ` (${CLAN_RANK_LABELS[profile.clan.member_rank]})`}
                  </Link>
                </>
              )}
              {profile.basic_info.last_seen_time && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Last seen {formatIsoDate(profile.basic_info.last_seen_time)}</span>
                </>
              )}
            </div>

            {/* Level XP Bar */}
            <div className="max-w-sm space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                <span>Level {levelInfo.level}</span>
                <span>
                  {formatNumber(levelInfo.current_xp)} / {formatNumber(levelInfo.next_level_xp)} XP
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div className="h-full bg-amber-500" style={{ width: `${xpPct}%` }} />
              </div>
            </div>

            {/* Rating / Consistency / Streaks Metadata Line */}
            {(ratingOverview?.avgCopsRating != null || streaks) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs">
                {ratingOverview?.avgCopsRating != null && (
                  <span className="font-mono font-semibold text-amber-400 tabular-nums">
                    C-Ops Rating {formatDecimal(ratingOverview.avgCopsRating, 2)}
                  </span>
                )}
                {ratingOverview?.consistencyScore != null && (
                  <span className="text-slate-300 font-mono tabular-nums">
                    Consistency {ratingOverview.consistencyScore}/100
                    {ratingOverview.consistencyTier ? ` (${ratingOverview.consistencyTier})` : ''}
                  </span>
                )}
                {streaks && streaks.winStreak >= 2 && (
                  <span className="inline-flex items-center gap-1 font-mono text-emerald-400 tabular-nums">
                    <Flame className="h-3.5 w-3.5" />
                    {streaks.winStreak}W Streak
                  </span>
                )}
                {streaks && streaks.dailyPlayStreak >= 2 && (
                  <span className="font-mono text-sky-400 tabular-nums">
                    {streaks.dailyPlayStreak}d Daily Streak
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Ranked Standing + Action Buttons */}
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center lg:flex-col lg:items-end shrink-0">
            <div className="flex items-center gap-4">
              <RankEmblem
                rank={profile.stats.ranked.rank}
                placementMatchesLeft={profile.stats.ranked.placement_matches_left}
                globalPosition={profile.stats.ranked.global_position}
                size={56}
              />
              <div>
                <p
                  className={`font-display text-2xl font-bold leading-none ${getRankAccentClass(
                    profile.stats.ranked.rank
                  )}`}
                >
                  {getRankLabel(
                    profile.stats.ranked.rank,
                    profile.stats.ranked.placement_matches_left
                  )}
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                  {formatNumber(profile.stats.ranked.mmr)} MMR
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400 font-mono tabular-nums">
                  Peak: {getRankLabel(profile.stats.ranked.highest_rank)}
                  {profile.stats.ranked.global_position > 0 &&
                    ` · Global #${formatNumber(profile.stats.ranked.global_position)}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={followBusy}
                onClick={handleToggleFollow}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isFollowing
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                    : 'border-white/15 bg-[#0A0D12] text-slate-200 hover:border-amber-500/40 hover:text-amber-400'
                }`}
              >
                {isFollowing ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                {isFollowing ? t('profile_following') : t('profile_follow_alerts')}
              </button>

              {overviewInsights?.isRegistered && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={onManualSync}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0A0D12] px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-400 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
              )}

              <Link
                to={`/compare?a=${userId}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0A0D12] px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/40 hover:text-amber-400 whitespace-nowrap"
              >
                <GitCompare className="h-3.5 w-3.5" />
                {t('profile_compare')}
              </Link>

              <button
                type="button"
                onClick={() => setShowShareModal((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 whitespace-nowrap cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share / Wrapped
              </button>
            </div>
          </div>
        </div>

        {/* Share / Season Wrapped Drawer */}
        {showShareModal && (
          <div className="mt-5 rounded-lg border border-amber-500/30 bg-[#0A0D12] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-amber-400">Season Wrapped &amp; Shareable Assets</p>
                <p className="text-xs text-slate-400">
                  Download high-res PNG cards, copy your permanent profile link, or embed a live SVG rank badge.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="rounded p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close share drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadShareCard('card')}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download Share Card (1200×630)
              </button>
              <button
                type="button"
                onClick={() => downloadShareCard('story')}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white hover:border-amber-500/40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download Story (1080×1920)
              </button>
              <button
                type="button"
                onClick={() => copyText('bio', bioUrl, 'profile link')}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
              >
                {copiedKey === 'bio' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                Copy Bio Link
              </button>
              <button
                type="button"
                onClick={() => copyText('badge', `![C-Ops Rank](${badgeUrl})`, 'SVG badge markdown')}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
              >
                {copiedKey === 'badge' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                Copy SVG Badge
              </button>
            </div>

            {!overviewInsights?.isRegistered && (
              <p className="text-xs text-slate-400">
                Tip: {firebaseUser ? <Link to="/account" className="text-amber-400 hover:underline">Verify this IGN in Account</Link> : 'Sign in & verify this IGN'} to include archived match stats and C-Ops Rating on your cards.
              </p>
            )}
          </div>
        )}
      </div>

      {/* URL-Synced 4-Tab Bar */}
      <nav
        aria-label="Player profile sections"
        className="flex items-center gap-6 overflow-x-auto border-t border-white/[0.08] px-6"
      >
        <NavLink to={`/p/${userId}`} end className={tabClass}>
          {({ isActive }) => (
            <>
              {t('profile_tab_overview')}
              {isActive && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500" />}
            </>
          )}
        </NavLink>
        <NavLink to={`/p/${userId}/matches`} className={tabClass}>
          {({ isActive }) => (
            <>
              {t('profile_tab_matches')}
              {isActive && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500" />}
            </>
          )}
        </NavLink>
        <NavLink to={`/p/${userId}/arsenal`} className={tabClass}>
          {({ isActive }) => (
            <>
              {t('profile_tab_arsenal')}
              {isActive && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500" />}
            </>
          )}
        </NavLink>
        <NavLink to={`/p/${userId}/goals`} className={tabClass}>
          {({ isActive }) => (
            <>
              {t('profile_tab_goals')}
              {isActive && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500" />}
            </>
          )}
        </NavLink>
      </nav>
    </section>
  );
}

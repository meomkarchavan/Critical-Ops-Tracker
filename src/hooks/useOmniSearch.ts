import { useEffect, useMemo, useRef, useState } from 'react';
import type { OmniSearchItem } from '@/src/components/ui/CommandSearchBar';
import type { LiveStreamerItem } from '@/src/lib/hubApi';
import type { Profile, RecentPlayer } from '@/src/lib/types';

export interface UseOmniSearchOptions {
  query: string;
  recentPlayers: RecentPlayer[];
  liveStreamers: LiveStreamerItem[];
}

export function useOmniSearch({
  query,
  recentPlayers,
  liveStreamers,
}: UseOmniSearchOptions) {
  const [remoteItems, setRemoteItems] = useState<OmniSearchItem[]>([]);
  const requestSeqRef = useRef(0);

  const localItems = useMemo<OmniSearchItem[]>(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return [];

    const streamerMatches: OmniSearchItem[] = liveStreamers
      .filter((s) => s.displayName.toLowerCase().includes(trimmed))
      .slice(0, 2)
      .map((s) => ({
        id: `streamer-${s.id}`,
        label: s.displayName,
        sublabel: 'Live Streamer',
        category: 'streamer',
        href: `/live`,
      }));

    const playerMatches: OmniSearchItem[] = recentPlayers
      .filter(
        (p) =>
          p.name.toLowerCase().includes(trimmed) ||
          String(p.userId).includes(trimmed)
      )
      .slice(0, 4)
      .map((p) => ({
        id: `player-${p.userId}`,
        label: p.clanTag ? `[${p.clanTag}] ${p.name}` : p.name,
        sublabel: p.mmr ? `${p.mmr} MMR` : 'Recent Player',
        category: 'player',
        href: `/p/${p.userId}`,
      }));

    return [...streamerMatches, ...playerMatches];
  }, [query, recentPlayers, liveStreamers]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || /^\d+$/.test(trimmed)) {
      setRemoteItems([]);
      return;
    }

    const seq = ++requestSeqRef.current;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ usernames: trimmed });
        const res = await fetch(`/api/cops/profile?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok || controller.signal.aborted || seq !== requestSeqRef.current) {
          return;
        }
        const raw = (await res.json()) as Profile | Profile[];
        if (controller.signal.aborted || seq !== requestSeqRef.current) {
          return;
        }
        const profiles = Array.isArray(raw) ? raw : [raw];
        const next: OmniSearchItem[] = [];

        for (const prof of profiles) {
          if (!prof?.basic_info?.user_id) continue;
          next.push({
            id: `api-player-${prof.basic_info.user_id}`,
            label: prof.clan?.basic_info?.tag
              ? `[${prof.clan.basic_info.tag}] ${prof.basic_info.name}`
              : prof.basic_info.name,
            sublabel: prof.stats?.ranked?.mmr
              ? `${prof.stats.ranked.mmr} MMR`
              : 'Player',
            category: 'player',
            href: `/p/${prof.basic_info.user_id}`,
          });

          if (prof.clan?.basic_info?.id && prof.clan.basic_info.name) {
            next.push({
              id: `api-clan-${prof.clan.basic_info.id}`,
              label: prof.clan.basic_info.tag
                ? `[${prof.clan.basic_info.tag}] ${prof.clan.basic_info.name}`
                : prof.clan.basic_info.name,
              sublabel: 'Clan',
              category: 'clan',
              href: `/clan/${prof.clan.basic_info.id}`,
            });
          }
        }

        setRemoteItems(next);
      } catch {
        // Ignore aborts and non-fatal search lookup errors
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const items = useMemo<OmniSearchItem[]>(() => {
    const seen = new Set<string>();
    const merged: OmniSearchItem[] = [];
    for (const item of [...remoteItems, ...localItems]) {
      if (seen.has(item.href)) continue;
      seen.add(item.href);
      merged.push(item);
      if (merged.length >= 6) break;
    }
    return merged;
  }, [remoteItems, localItems]);

  return { items };
}

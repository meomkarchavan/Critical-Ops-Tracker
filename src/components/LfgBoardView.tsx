import { CompeteSubNav } from '@/src/components/CompeteSubNav';
import { Clock, Globe, Swords, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/src/lib/AuthContext';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { SkeletonBlock } from '@/src/components/ui/SkeletonBlock';
import { SpecRow } from '@/src/components/ui/SpecRow';
import { StatusPill } from '@/src/components/ui/StatusPill';
import { fetchLfgPosts, type LfgPostItem } from '@/src/lib/hubApi';
import type { UiLang } from '@/src/lib/i18n';

export interface LfgBoardViewProps {
 lang: UiLang;
 onNotify: (msg: string) => void;
}

function formatFreshness(iso: string): string {
 const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
 if (diffSec < 60) return `${diffSec}s ago`;
 const diffMin = Math.floor(diffSec / 60);
 if (diffMin < 60) return `${diffMin}m ago`;
 const diffHr = Math.floor(diffMin / 60);
 return `${diffHr}h ago`;
}

export function LfgBoardView({ lang: _lang, onNotify: _onNotify }: LfgBoardViewProps) {
 const [openOnly, setOpenOnly] = useState(true);
 const navigate = useNavigate();
  const { firebaseUser, signInWithGoogle } = useAuth();
  const [regionFilter, setRegionFilter] = useState('all');
 const [posts, setPosts] = useState<LfgPostItem[]>([]);
 const [loading, setLoading] = useState(true);

 useEffect(() => {
 let active = true;
 setLoading(true);
 fetchLfgPosts(openOnly)
 .then((res) => {
 if (active) setPosts(res.posts ?? []);
 })
 .catch(() => {
 if (active) setPosts([]);
 })
 .finally(() => {
 if (active) setLoading(false);
 });
 return () => {
 active = false;
 };
 }, [openOnly]);

 const filtered =
 regionFilter === 'all'
 ? posts
 : posts.filter((p) => p.region.toLowerCase() === regionFilter);

 return (
 <div className="space-y-3">
      <CompeteSubNav />
 <PebbleCard className="flex flex-wrap items-center justify-between gap-3">
 <div>
 <h1 className="text-[22px] font-semibold tracking-tight text-ink">
 LFG &amp; Scrims Board
 </h1>
 <p className="mt-0.5 text-[12px] text-ink-2">
 Active ranked party listings, scrim requests, and regional tryouts.
 </p>
 </div>

 <div className="flex flex-wrap items-center gap-2">
 <button
 type="button"
 aria-pressed={openOnly}
 onClick={() => setOpenOnly((prev) => !prev)}
 className="cursor-pointer rounded-full bg-inset px-3 py-1.5 text-[12px] font-medium text-ink transition-colors hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent"
 >
 {openOnly ? 'Open Only' : 'All Listings'}
 </button>

 <select
 aria-label="Filter LFG by region"
 value={regionFilter}
 onChange={(e) => setRegionFilter(e.target.value)}
 className="cursor-pointer rounded-full bg-inset px-3 py-1.5 text-[12px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent"
 >
 <option value="all">All Regions</option>
 <option value="india">India</option>
 <option value="sea">SEA</option>
 <option value="eu">EU</option>
 <option value="na">NA</option>
 </select>
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={() => (firebaseUser ? navigate("/community") : void signInWithGoogle())}
              className="cursor-pointer rounded-full bg-accent-btn px-4 py-2 text-sm font-medium text-accent-btn-fg transition-opacity hover:opacity-90"
            >
              {firebaseUser ? "+ Post LFG / Scrim" : "Sign in to Post"}
            </button>
          )}
 </div>
 </PebbleCard>

 {loading ? (
 <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
 <SkeletonBlock className="h-44 rounded-card" />
 <SkeletonBlock className="h-44 rounded-card" />
 </div>
 ) : filtered.length === 0 ? (
 <PebbleCard className="py-12 text-center space-y-3">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-inset text-ink-2">
            <Users className="size-5" />
          </div>
          <h2 className="text-base font-semibold text-ink">No active LFG or scrims yet</h2>
          <p className="mx-auto max-w-md text-xs text-ink-2">
            Be the first to post a ranked stack, scrim request, or clan tryout.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => (firebaseUser ? navigate("/community") : void signInWithGoogle())}
              className="cursor-pointer rounded-full bg-accent-btn px-5 py-2 text-sm font-medium text-accent-btn-fg transition-opacity hover:opacity-90"
            >
              {firebaseUser ? "+ Post LFG / Scrim" : "Sign In to Post LFG"}
            </button>
          </div>
        </PebbleCard>
 ) : (
 <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
 {filtered.map((post) => (
 <PebbleCard key={post.id} className="space-y-3">
 <div className="flex items-start justify-between gap-2">
 <div className="flex min-w-0 items-center gap-2.5">
 <span className="grid size-9 shrink-0 place-items-center rounded-row bg-inset text-ink">
 <Swords className="size-4" strokeWidth={1.75} />
 </span>
 <div className="min-w-0">
 <p className="truncate text-[14px] font-semibold text-ink">
 {post.username}
 </p>
 <p className="truncate text-[12px] text-ink-2">
 {post.note || 'Ranked party / scrim'}
 </p>
 </div>
 </div>
 <StatusPill variant={post.openToInvites ? 'win' : 'neutral'}>
 {post.openToInvites ? 'Open' : 'Closed'}
 </StatusPill>
 </div>

 <div className="space-y-1.5">
 <SpecRow
 icon={<Globe className="size-3.5" />}
 label="Region & Role"
 value={`${post.region.toUpperCase()} · ${post.role}`}
 />
 <SpecRow
 icon={<Users className="size-3.5" />}
 label="MMR"
 value={post.mmr > 0 ? post.mmr.toLocaleString('en-US') : 'Unranked'}
 />
 <SpecRow
 icon={<Clock className="size-3.5" />}
 label="Posted"
 value={formatFreshness(post.createdAt)}
 />
 </div>
 </PebbleCard>
 ))}
 </div>
 )}
 </div>
 );
}

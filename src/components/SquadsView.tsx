import { Plus, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { SkeletonBlock } from '@/src/components/ui/SkeletonBlock';
import { SpecRow } from '@/src/components/ui/SpecRow';
import { StatusPill } from '@/src/components/ui/StatusPill';
import { useAuth } from '@/src/lib/AuthContext';
import {
  createSquadApi,
  fetchMySquads,
  joinSquadApi,
  type SquadSummaryItem,
} from '@/src/lib/hubApi';
import type { UiLang } from '@/src/lib/i18n';

export interface SquadsViewProps {
  lang: UiLang;
  onNotify: (msg: string) => void;
}

export function SquadsView({ lang: _lang, onNotify }: SquadsViewProps) {
  const { firebaseUser, getIdToken, signInWithGoogle } = useAuth();
  const [squads, setSquads] = useState<SquadSummaryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadSquads = useCallback(async () => {
    if (!firebaseUser) {
      setSquads([]);
      return;
    }
    setLoading(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetchMySquads(token);
      setSquads(res.squads ?? []);
    } catch {
      setSquads([]);
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, getIdToken]);

  useEffect(() => {
    void loadSquads();
  }, [loadSquads]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      await createSquadApi(token, trimmed);
      setNewName('');
      onNotify(`Squad "${trimmed}" created.`);
      await loadSquads();
    } catch {
      onNotify('Could not create squad.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inviteCode.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      await joinSquadApi(token, trimmed);
      setInviteCode('');
      onNotify('Joined squad.');
      await loadSquads();
    } catch {
      onNotify('Invalid or expired invite code.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <PebbleCard>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">
          Squads
        </h1>
        <p className="mt-0.5 text-[12px] text-ink-2">
          Create a squad or join via invite code to track shared ranked progress.
        </p>
      </PebbleCard>

      {!firebaseUser ? (
        <PebbleCard className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-ink-2">
            Sign in with Google to create or join a Critical Ops squad.
          </p>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="cursor-pointer rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
          >
            Sign in
          </button>
        </PebbleCard>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <PebbleCard as="section" className="space-y-2.5">
            <h2 className="text-[14px] font-medium text-ink">Create Squad</h2>
            <form onSubmit={handleCreate} className="flex gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Squad name..."
                aria-label="New squad name"
                className="min-w-0 flex-1 rounded-row bg-inset px-3 py-2 text-[12px] text-ink placeholder:text-ink-2 focus:outline-2 focus:outline-accent"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-row bg-accent-btn px-3.5 py-2 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Plus className="size-3.5" />
                Create
              </button>
            </form>
          </PebbleCard>

          <PebbleCard as="section" className="space-y-2.5">
            <h2 className="text-[14px] font-medium text-ink">Join by Invite Code</h2>
            <form onSubmit={handleJoin} className="flex gap-2">
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Invite code..."
                aria-label="Squad invite code"
                className="min-w-0 flex-1 rounded-row bg-inset px-3 py-2 text-[12px] text-ink placeholder:text-ink-2 focus:outline-2 focus:outline-accent"
              />
              <button
                type="submit"
                disabled={submitting}
                className="cursor-pointer rounded-row bg-inset px-3.5 py-2 text-[12px] font-medium text-ink transition-colors hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent"
              >
                Join
              </button>
            </form>
          </PebbleCard>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <SkeletonBlock className="h-36 rounded-card" />
          <SkeletonBlock className="h-36 rounded-card" />
        </div>
      ) : squads.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {squads.map((sq) => (
            <PebbleCard key={sq.id} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-9 place-items-center rounded-row bg-inset text-ink">
                    <Users className="size-4" strokeWidth={1.75} />
                  </span>
                  <div>
                    <p className="text-[15px] font-semibold text-ink">{sq.name}</p>
                    <p className="text-[11px] text-ink-2">/{sq.slug}</p>
                  </div>
                </div>
                <StatusPill variant="neutral">Roster</StatusPill>
              </div>
              <SpecRow label="Members" value={sq.memberCount} />
              <Link
                to={`/squad/${encodeURIComponent(sq.slug)}`}
                className="inline-flex w-full items-center justify-center rounded-row bg-inset px-3 py-2 text-[12px] font-medium text-ink transition-colors hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent"
              >
                Open Squad →
              </Link>
            </PebbleCard>
          ))}
        </div>
      ) : null}
    </div>
  );
}

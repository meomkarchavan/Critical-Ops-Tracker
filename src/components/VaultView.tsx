import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Clapperboard,
  Copy,
  ExternalLink,
  Film,
  Flag,
  Plus,
  ThumbsUp,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import {
  createVaultEntryApi,
  fetchVaultEntries,
  reportVaultEntryApi,
  toggleVaultUpvoteApi,
  type VaultEntryItem,
} from '../lib/hubApi';
import { MAPS_BY_ID } from '../lib/constants';

const MAP_OPTIONS = Object.entries(MAPS_BY_ID)
  .map(([id, name]) => ({ id: Number(id), name }))
  .sort((a, b) => a.name.localeCompare(b.name));

export const VaultView: React.FC = () => {
  const { firebaseUser, getIdToken, signInWithGoogle } = useAuth();
  const [entries, setEntries] = useState<VaultEntryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [typeFilter, setTypeFilter] = useState<'all' | 'replay' | 'clip'>('all');
  const [sortBy, setSortBy] = useState<'top' | 'new'>('top');
  const [mapFilter, setMapFilter] = useState<string>('');
  const [tagFilter, setTagFilter] = useState<string>('');

  // Submission Modal
  const [showSubmit, setShowSubmit] = useState(false);
  const [entryType, setEntryType] = useState<'replay' | 'clip'>('replay');
  const [title, setTitle] = useState('');
  const [replayId, setReplayId] = useState('');
  const [clipUrl, setClipUrl] = useState('');
  const [matchId, setMatchId] = useState('');
  const [mapId, setMapId] = useState('');
  const [note, setNote] = useState('');
  const [tags, setTags] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<number>>(new Set());

  const loadEntries = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = firebaseUser ? await getIdToken() : null;
      const res = await fetchVaultEntries(
        {
          type: typeFilter,
          sort: sortBy,
          mapId: mapFilter ? Number(mapFilter) : null,
          tag: tagFilter.trim() || undefined,
        },
        token
      );
      setEntries(res.entries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Replay Vault.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEntries();
  }, [typeFilter, sortBy, mapFilter, tagFilter, firebaseUser?.uid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');
      await createVaultEntryApi(token, {
        entryType,
        title,
        replayId: replayId.trim() || null,
        clipUrl: entryType === 'clip' ? clipUrl.trim() : null,
        matchId: matchId.trim() || null,
        mapId: mapId ? Number(mapId) : null,
        note,
        tags,
      });
      setTitle('');
      setReplayId('');
      setClipUrl('');
      setMatchId('');
      setMapId('');
      setNote('');
      setTags('');
      setShowSubmit(false);
      await loadEntries();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpvote = async (entryId: number) => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await toggleVaultUpvoteApi(token, entryId);
      setEntries((prev) =>
        prev.map((item) =>
          item.id === entryId
            ? { ...item, upvotedByViewer: res.upvoted, upvoteCount: res.upvoteCount }
            : item
        )
      );
    } catch {
      // ignore transient error
    }
  };

  const handleReport = async (entryId: number) => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    try {
      const token = await getIdToken();
      if (!token) return;
      await reportVaultEntryApi(token, entryId);
      setReportedIds((prev) => new Set(prev).add(entryId));
    } catch {
      // ignore
    }
  };

  const copyReplay = (id: number, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Header + Submit CTA */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-100">
            Replay Vault & Community Clips
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Browse verified clutches, aces, and tactical match replays linked directly to Critical Ops scoreboards.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowSubmit((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition whitespace-nowrap shrink-0"
        >
          {showSubmit ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showSubmit ? 'Close Form' : 'Submit Replay or Clip'}
        </button>
      </div>

      {/* Submission Drawer */}
      {showSubmit && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-[#121720] border border-amber-500/40 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-100">
              Submit to Replay Vault
            </h3>
            <div className="inline-flex rounded-lg bg-[#0A0D12] border border-white/[0.08] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setEntryType('replay')}
                className={`px-3 py-1 rounded-md font-medium whitespace-nowrap ${
                  entryType === 'replay'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Match Replay ID
              </button>
              <button
                type="button"
                onClick={() => setEntryType('clip')}
                className={`px-3 py-1 rounded-md font-medium whitespace-nowrap ${
                  entryType === 'clip'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Video Clip Link
              </button>
            </div>
          </div>

          {!firebaseUser && (
            <p className="text-xs text-amber-300">
              Sign in with a verified Critical Ops IGN to submit replays or clips.
            </p>
          )}

          {submitError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              {submitError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Title *</label>
              <input
                type="text"
                required
                maxLength={120}
                placeholder="e.g. 1v4 Clutch on Bureau B-Site"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            {entryType === 'clip' ? (
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  HTTPS Clip URL * (YouTube, Twitch, Kick, Medal.tv, Streamable)
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://youtu.be/..."
                  value={clipUrl}
                  onChange={(e) => setClipUrl(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  In-Game Replay ID * (or leave blank if Archived Match ID below has one)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="Replay code from Critical Ops match summary"
                  value={replayId}
                  onChange={(e) => setReplayId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-slate-100 font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Linked Match ID (optional — auto-fills map & replay ID)
              </label>
              <input
                type="text"
                placeholder="64-character Critical Ops Match ID"
                value={matchId}
                onChange={(e) => setMatchId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-slate-100 font-mono focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Map</label>
                <select
                  value={mapId}
                  onChange={(e) => setMapId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="">Auto / Any</option>
                  {MAP_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  placeholder="ace, clutch, sniper"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Note / Round Timestamp</label>
            <textarea
              rows={2}
              maxLength={600}
              placeholder="e.g. Round 14 eco retake with Deagle"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0A0D12] border border-white/[0.08] rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSubmit(false)}
              className="px-3 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Publish to Vault'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 bg-[#121720] border border-white/[0.08] rounded-xl p-3">
        <div className="inline-flex rounded-lg bg-[#0A0D12] border border-white/[0.08] p-0.5 text-xs">
          {(['all', 'replay', 'clip'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1 rounded-md font-medium capitalize whitespace-nowrap transition ${
                typeFilter === t
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t === 'all' ? 'All Entries' : t === 'replay' ? 'Replays' : 'Clips'}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-lg bg-[#0A0D12] border border-white/[0.08] p-0.5 text-xs">
          {(['top', 'new'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSortBy(s)}
              className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition ${
                sortBy === s
                  ? 'bg-slate-700 text-slate-100 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {s === 'top' ? 'Top Voted' : 'Newest'}
            </button>
          ))}
        </div>

        <select
          value={mapFilter}
          onChange={(e) => setMapFilter(e.target.value)}
          className="px-3 py-1.5 text-xs bg-[#0A0D12] border border-white/[0.08] rounded-lg text-slate-200"
        >
          <option value="">All Maps</option>
          {MAP_OPTIONS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>

        <input
          type="text"
          placeholder="Filter by tag (e.g. clutch)"
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          className="px-3 py-1.5 text-xs bg-[#0A0D12] border border-white/[0.08] rounded-lg text-slate-200 focus:outline-none focus:border-amber-500 flex-1 min-w-[160px]"
        />
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Vault Entries Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-[#121720] border border-white/[0.08] animate-pulse" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-xl bg-[#121720] border border-white/[0.08] p-10 text-center space-y-2">
          <Film className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-200">No entries match your filters</p>
          <p className="text-xs text-slate-400">
            Share a Replay ID from any Match Scoreboard or submit a highlight clip above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {entries.map((entry) => (
            <article
              key={entry.id}
              className="rounded-xl bg-[#121720] border border-white/[0.08] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                {/* Metadata row (no pill clutter — clean text with dot separators) */}
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <div className="flex items-center gap-1.5 truncate">
                    {entry.entryType === 'clip' ? (
                      <Clapperboard className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <Film className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-200 uppercase tracking-wider text-[11px]">
                      {entry.entryType}
                    </span>
                    {entry.mapName && <span>· {entry.mapName}</span>}
                    {entry.matchScore && (
                      <span className="tabular-nums">
                        · {entry.matchScore.scoreTeam0}–{entry.matchScore.scoreTeam1}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0">
                    {new Date(entry.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-100 leading-snug">
                    {entry.title}
                  </h3>
                  {entry.note && (
                    <p className="text-xs text-slate-400 mt-1 line-clamp-3">{entry.note}</p>
                  )}
                </div>

                {/* Safe inline preview for YouTube / Streamable or outbound link for other allowlisted hosts */}
                {entry.entryType === 'clip' && entry.clipUrl && (
                  <div>
                    {entry.clipProvider === 'youtube' && entry.clipEmbedId ? (
                      <div className="aspect-video rounded-lg overflow-hidden border border-white/[0.08] bg-black">
                        <iframe
                          src={`https://www.youtube-nocookie.com/embed/${entry.clipEmbedId}`}
                          title={entry.title}
                          className="w-full h-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    ) : entry.clipProvider === 'streamable' && entry.clipEmbedId ? (
                      <div className="aspect-video rounded-lg overflow-hidden border border-white/[0.08] bg-black">
                        <iframe
                          src={`https://streamable.com/e/${entry.clipEmbedId}`}
                          title={entry.title}
                          className="w-full h-full"
                          allowFullScreen
                        />
                      </div>
                    ) : (
                      <a
                        href={entry.clipUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#0A0D12] border border-white/[0.08] text-amber-400 hover:border-amber-500/50 transition"
                      >
                        Watch on {entry.clipProvider ? entry.clipProvider.toUpperCase() : 'External Host'}
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}

                {/* Replay ID copy strip */}
                {entry.replayId && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0A0D12] border border-white/[0.08]">
                    <div className="min-w-0">
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                        Replay ID
                      </span>
                      <span className="text-xs font-mono text-slate-200 truncate block">
                        {entry.replayId}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyReplay(entry.id, entry.replayId!)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[#121720] border border-white/[0.08] text-slate-200 hover:border-amber-500/50 shrink-0"
                    >
                      {copiedId === entry.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                )}

                {entry.tags.length > 0 && (
                  <div className="text-xs text-slate-500">
                    {entry.tags.map((t) => `#${t}`).join('  ')}
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 truncate">
                  <Link
                    to={`/p/${entry.submitterCopsUserId}`}
                    className="font-medium text-slate-300 hover:text-amber-400 truncate"
                  >
                    {entry.submitterIgn}
                  </Link>
                  {entry.matchId && (
                    <Link
                      to={`/match/${entry.matchId}`}
                      className="text-amber-400 hover:text-amber-300 font-medium whitespace-nowrap"
                    >
                      View Scoreboard →
                    </Link>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleUpvote(entry.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-semibold tabular-nums transition ${
                      entry.upvotedByViewer
                        ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                        : 'bg-[#0A0D12] border-white/[0.08] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    {entry.upvoteCount}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReport(entry.id)}
                    disabled={reportedIds.has(entry.id)}
                    title="Flag entry for moderator review"
                    className="p-1.5 rounded-md border border-white/[0.08] bg-[#0A0D12] text-slate-500 hover:text-red-400 hover:border-red-500/40 disabled:opacity-40"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

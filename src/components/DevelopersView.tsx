import { Check, Code2, Copy, ExternalLink, Terminal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

type WidgetKind = 'player' | 'clan' | 'leaderboard';

export function DevelopersView() {
  const [widgetKind, setWidgetKind] = useState<WidgetKind>('leaderboard');
  const [playerId, setPlayerId] = useState('16132944');
  const [clanId, setClanId] = useState('tag:SFGN');
  const [region, setRegion] = useState('IN');
  const [limit, setLimit] = useState(10);
  const [copied, setCopied] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://copstracker.app';

  const embedPath = useMemo(() => {
    if (widgetKind === 'player') {
      const cleanId = playerId.replace(/\D+/g, '') || '16132944';
      return `/embed/player/${cleanId}`;
    }
    if (widgetKind === 'clan') {
      return `/embed/clan/${encodeURIComponent(clanId.trim() || 'tag:SFGN')}`;
    }
    const qs = new URLSearchParams();
    if (region && region !== 'ALL') qs.set('region', region);
    qs.set('limit', String(limit));
    return `/embed/leaderboard?${qs.toString()}`;
  }, [widgetKind, playerId, clanId, region, limit]);

  const iframeHeight = widgetKind === 'leaderboard' ? 380 : 250;
  const iframeSnippet = `<iframe src="${origin}${embedPath}" width="420" height="${iframeHeight}" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy" title="CopsHub Widget"></iframe>`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(iframeSnippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-8 pb-16">
      <header className="border-b border-white/[0.08] pb-5">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
          <Code2 className="h-4 w-4" />
          <span>Public Cached API v1 &amp; Embeddable Widgets</span>
        </div>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Developers &amp; Community Embeds
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-400">
          Drop live Critical Ops player cards, clan scouting summaries, or regional leaderboards onto
          your clan website, tournament page, or creator bio. Powered strictly by cached PostgreSQL
          snapshots (60 req/min per IP, CORS enabled).
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Created by <span className="font-medium text-slate-300">Katsura</span> (
          <a
            href="https://www.youtube.com/@kat2ura"
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-400 hover:underline"
          >
            YouTube
          </a>{' '}
          ·{' '}
          <a
            href="https://discord.gg/7BSqyR4rr"
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-400 hover:underline"
          >
            Discord
          </a>
          ) · Upstream game data sourced from the{' '}
          <a
            href="https://criticalopsgame.com/api/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-300 underline decoration-slate-600 hover:text-amber-400"
          >
            Critical Ops Public API
          </a>
          .
        </p>
      </header>

      {/* Interactive Embed Builder */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-5 space-y-4">
          <h2 className="font-display text-xl font-bold text-white">1. Configure Widget</h2>

          <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-white/[0.08] bg-[#0A0D12] p-1">
            {(['leaderboard', 'player', 'clan'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setWidgetKind(kind)}
                className={`rounded-md py-1.5 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  widgetKind === kind
                    ? 'bg-amber-500 text-[#0A0D12]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {kind}
              </button>
            ))}
          </div>

          {widgetKind === 'player' && (
            <div>
              <label className="block text-[11px] font-medium text-slate-300">
                Critical Ops Numeric User ID
              </label>
              <input
                type="text"
                value={playerId}
                onChange={(e) => setPlayerId(e.target.value)}
                placeholder="e.g. 16132944"
                className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          )}

          {widgetKind === 'clan' && (
            <div>
              <label className="block text-[11px] font-medium text-slate-300">
                Clan ID or Tag Key (e.g. tag:SFGN)
              </label>
              <input
                type="text"
                value={clanId}
                onChange={(e) => setClanId(e.target.value)}
                placeholder="tag:SFGN"
                className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          )}

          {widgetKind === 'leaderboard' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Region</label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value="ALL">All Regions</option>
                  <option value="IN">India (IN)</option>
                  <option value="SG">SEA (SG)</option>
                  <option value="EU">Europe (EU)</option>
                  <option value="NA">North America (NA)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Rows</label>
                <input
                  type="number"
                  min={3}
                  max={25}
                  value={limit}
                  onChange={(e) => setLimit(Math.min(25, Math.max(3, Number(e.target.value) || 10)))}
                  className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-300">Embed HTML Snippet</span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied!' : 'Copy iframe'}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#0A0D12] p-3 font-mono text-[11px] text-slate-300">
              {iframeSnippet}
            </pre>
            <a
              href={embedPath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:underline"
            >
              Open standalone widget in new tab
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Live Preview */}
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-white">2. Live Preview</h2>
            <span className="font-mono text-[11px] text-slate-400">{embedPath}</span>
          </div>
          <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0A0D12]">
            <iframe
              key={embedPath}
              src={embedPath}
              title="CopsHub Embed Preview"
              className="w-full"
              style={{ height: `${iframeHeight}px`, border: 0 }}
            />
          </div>
        </div>
      </section>

      {/* Public API v1 Docs */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              Public Read-Only JSON API (v1)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-emerald-400">
            60 req/min per IP · CORS * · Cache-Control: 120s
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 space-y-2">
            <p className="font-mono text-xs font-bold text-amber-400">
              GET /api/v1/public/player/:copsUserId
            </p>
            <p className="text-xs text-slate-400">
              Returns archived profile summary, C-Ops Rating, consistency score, win/loss streak,
              and the last 10 matches for any public tracked player.
            </p>
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 space-y-2">
            <p className="font-mono text-xs font-bold text-amber-400">
              GET /api/v1/public/clan/:clanId
            </p>
            <p className="text-xs text-slate-400">
              Returns indexed clan overview, top 10 roster members by MMR, Best &amp; Ban-Worthy
              maps, and map pool win rates.
            </p>
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 space-y-2">
            <p className="font-mono text-xs font-bold text-amber-400">
              GET /api/v1/public/leaderboard?region=IN&amp;limit=25
            </p>
            <p className="text-xs text-slate-400">
              Returns top verified/tracked players filtered by region (<code>IN</code>,{' '}
              <code>SG</code>, <code>EU</code>, <code>NA</code>, etc.), up to 50 rows.
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          Looking for full personal match exports? Visit any player&apos;s{' '}
          <Link to="/leaderboards/community" className="text-amber-400 hover:underline">
            Matches tab
          </Link>{' '}
          or your{' '}
          <Link to="/account" className="text-amber-400 hover:underline">
            Account page
          </Link>{' '}
          to download up to 1,000 matches as CSV or JSON.
        </p>
      </section>
    </div>
  );
}

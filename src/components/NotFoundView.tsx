import { Compass, Home } from 'lucide-react';
import { Link } from 'react-router-dom';

export function NotFoundView() {
  return (
    <div className="mx-auto max-w-lg py-20 text-center space-y-5">
      <Compass className="mx-auto h-12 w-12 text-amber-400/80" />
      <h1 className="font-display text-4xl font-bold tracking-tight text-white">
        Page Not Found
      </h1>
      <p className="text-sm text-slate-400">
        The route you requested doesn&apos;t exist on C-Ops Tracker. Return home or jump directly
        into leaderboards, live streams, or community squads.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-5 py-2.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400"
        >
          <Home className="h-4 w-4" />
          Back to Home
        </Link>
        <Link
          to="/leaderboards/global"
          className="rounded-md border border-white/10 bg-[#121720] px-4 py-2.5 text-xs font-medium text-slate-200 hover:text-white"
        >
          Leaderboards
        </Link>
        <Link
          to="/live"
          className="rounded-md border border-white/10 bg-[#121720] px-4 py-2.5 text-xs font-medium text-slate-200 hover:text-white"
        >
          Live Showcase
        </Link>
      </div>
    </div>
  );
}

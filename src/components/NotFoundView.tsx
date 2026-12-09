import { Compass, Home } from 'lucide-react';
import { Link } from 'react-router-dom';

export function NotFoundView() {
 return (
 <div className="mx-auto max-w-lg py-20 text-center space-y-5">
 <Compass className="mx-auto h-12 w-12 text-accent-text/80" />
 <h1 className="font-display text-4xl font-bold tracking-tight text-white">
 Page Not Found
 </h1>
 <p className="text-sm text-ink-2">
 The route you requested doesn&apos;t exist on C-Ops Tracker. Return home or jump directly
 into leaderboards, live streams, or community squads.
 </p>
 <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
 <Link
 to="/"
 className="inline-flex items-center gap-2 rounded-md bg-accent-btn text-accent-btn-fg px-5 py-2.5 text-xs font-semibold hover:opacity-90"
 >
 <Home className="h-4 w-4" />
 Back to Home
 </Link>
 <Link
 to="/leaderboards/global"
 className="rounded-md border border-transparent bg-surface pebble-card px-4 py-2.5 text-xs font-medium text-ink hover:text-white"
 >
 Leaderboards
 </Link>
 <Link
 to="/live"
 className="rounded-md border border-transparent bg-surface pebble-card px-4 py-2.5 text-xs font-medium text-ink hover:text-white"
 >
 Live Showcase
 </Link>
 </div>
 </div>
 );
}

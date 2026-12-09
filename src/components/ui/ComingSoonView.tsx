import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { PebbleCard } from './PebbleCard';

interface ComingSoonViewProps {
  badge?: string;
  title: string;
  description: string;
  highlights: string[];
}

export function ComingSoonView({
  badge = 'Coming Soon · Phase 2',
  title,
  description,
  highlights,
}: ComingSoonViewProps) {
  return (
    <div className="mx-auto max-w-5xl py-6">
      <PebbleCard className="relative overflow-hidden p-8 md:p-10">
        {/* Right-aligned faded banner */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-full md:w-2/3 opacity-25"
          style={{
            backgroundImage: 'url(/assets/banner-squad.webp)',
            backgroundSize: 'cover',
            backgroundPosition: 'center right',
            maskImage: 'linear-gradient(to left, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 85%)',
            WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 85%)',
          }}
        />

        <div className="relative z-10 max-w-2xl space-y-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/12 px-3 py-1 text-xs font-medium text-accent-text">
            <Sparkles className="size-3.5" />
            {badge}
          </span>

          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>

          <p className="text-sm leading-relaxed text-ink-2 sm:text-base">{description}</p>

          <div className="flex flex-wrap gap-2 pt-1">
            {highlights.map((item) => (
              <span
                key={item}
                className="rounded-full bg-inset px-3 py-1 text-xs font-medium text-ink"
              >
                {item}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to="/leaderboards"
              className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              Explore Leaderboards
              <ArrowRight className="size-4" />
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-full bg-inset px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-2"
            >
              Track a Player
            </Link>
          </div>
        </div>
      </PebbleCard>
    </div>
  );
}

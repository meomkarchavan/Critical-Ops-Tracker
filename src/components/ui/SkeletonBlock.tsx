import { cn } from '@/src/lib/cn';

export interface SkeletonBlockProps {
  className?: string;
}

export function SkeletonBlock({ className }: SkeletonBlockProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('skeleton-shimmer rounded-row', className)}
    />
  );
}

export function PageSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 p-4 lg:grid-cols-12"
    >
      <span className="sr-only">Loading…</span>

      {/* Left column */}
      <div className="space-y-3 lg:col-span-3">
        <SkeletonBlock className="h-20 w-full rounded-card" />
        <div className="grid grid-cols-2 gap-3">
          <SkeletonBlock className="h-32 rounded-card" />
          <SkeletonBlock className="h-32 rounded-card" />
          <SkeletonBlock className="h-32 rounded-card" />
          <SkeletonBlock className="h-32 rounded-card" />
        </div>
        <SkeletonBlock className="h-44 w-full rounded-card" />
      </div>

      {/* Centre column */}
      <div className="space-y-3 lg:col-span-6">
        <SkeletonBlock className="h-72 w-full rounded-card" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SkeletonBlock className="h-48 rounded-card" />
          <SkeletonBlock className="h-48 rounded-card" />
        </div>
      </div>

      {/* Right column */}
      <div className="space-y-3 lg:col-span-3">
        <SkeletonBlock className="h-[468px] w-full rounded-card" />
      </div>
    </div>
  );
}

export interface SkeletonBlockProps {
  className?: string;
}

export function SkeletonBlock({ className = '' }: SkeletonBlockProps) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer rounded-[14px] ${className}`.trim()}
    />
  );
}

export function PageSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading page"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 p-4 lg:grid-cols-12"
    >
      {/* Left column */}
      <div className="space-y-3 lg:col-span-3">
        <SkeletonBlock className="h-20 w-full rounded-[22px]" />
        <div className="grid grid-cols-2 gap-3">
          <SkeletonBlock className="h-32 rounded-[22px]" />
          <SkeletonBlock className="h-32 rounded-[22px]" />
          <SkeletonBlock className="h-32 rounded-[22px]" />
          <SkeletonBlock className="h-32 rounded-[22px]" />
        </div>
        <SkeletonBlock className="h-44 w-full rounded-[22px]" />
      </div>

      {/* Centre column */}
      <div className="space-y-3 lg:col-span-6">
        <SkeletonBlock className="h-72 w-full rounded-[22px]" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SkeletonBlock className="h-48 rounded-[22px]" />
          <SkeletonBlock className="h-48 rounded-[22px]" />
        </div>
      </div>

      {/* Right column */}
      <div className="space-y-3 lg:col-span-3">
        <SkeletonBlock className="h-[468px] w-full rounded-[22px]" />
      </div>
    </div>
  );
}

import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react';
import { cn } from '@/src/lib/cn';

type PebbleTag = 'div' | 'section' | 'article' | 'button' | 'a';

export type PebbleCardProps<T extends PebbleTag = 'div'> = {
  as?: T;
  children: ReactNode;
  interactive?: boolean;
  inset?: boolean;
  className?: string;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children' | 'className'>;

export function PebbleCard<T extends PebbleTag = 'div'>({
  as,
  children,
  interactive = false,
  inset = false,
  className,
  ...rest
}: PebbleCardProps<T>) {
  const Component = (as ?? 'div') as ElementType;
  const isInteractive = interactive || as === 'button' || as === 'a';

  return (
    <Component
      data-interactive={isInteractive ? 'true' : undefined}
      className={cn(
        'pebble-card p-4',
        inset ? 'bg-inset rounded-row' : 'bg-surface rounded-card',
        isInteractive &&
          'cursor-pointer hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent',
        className
      )}
      {...rest}
    >
      {children}
    </Component>
  );
}

import {
  Activity,
  Award,
  Flame,
  Home,
  Radio,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  User,
  Users,
  Video,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/src/lib/cn';

export interface LeftRailProps {
  liveCount: number;
  isStreamer: boolean;
  isAdmin: boolean;
}

const COMPETE_ITEMS = [
  { label: 'LFG & Scrims', href: '/lfg', icon: Swords },
  { label: 'Clans Directory', href: '/clans', icon: ShieldCheck },
  { label: 'Squads', href: '/squads', icon: Users },
  { label: 'Tournaments', href: '/tournaments', icon: Trophy },
] as const;

export function LeftRail({ liveCount, isStreamer, isAdmin }: LeftRailProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const [competeOpen, setCompeteOpen] = useState(false);
  const competeContainerRef = useRef<HTMLDivElement>(null);
  const competeTriggerRef = useRef<HTMLButtonElement>(null);
  const menuRefs = useRef<Array<HTMLAnchorElement | null>>([]);

  const pathname = location.pathname;

  const isCompeteActive =
    pathname.startsWith('/lfg') ||
    pathname.startsWith('/clans') ||
    pathname.startsWith('/clan/') ||
    pathname.startsWith('/squads') ||
    pathname.startsWith('/squad/') ||
    pathname.startsWith('/tournaments') ||
    pathname.startsWith('/community');

  useEffect(() => {
    setCompeteOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        competeContainerRef.current &&
        !competeContainerRef.current.contains(event.target as Node)
      ) {
        setCompeteOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (competeOpen) {
      menuRefs.current[0]?.focus();
    }
  }, [competeOpen]);

  const handleCompeteTriggerKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setCompeteOpen((prev) => !prev);
    } else if (e.key === 'Escape' && competeOpen) {
      e.preventDefault();
      setCompeteOpen(false);
    }
  };

  const handleMenuKeyDown = (
    e: React.KeyboardEvent<HTMLAnchorElement>,
    idx: number
  ) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setCompeteOpen(false);
      competeTriggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      menuRefs.current[(idx + 1) % COMPETE_ITEMS.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      menuRefs.current[
        (idx - 1 + COMPETE_ITEMS.length) % COMPETE_ITEMS.length
      ]?.focus();
    } else if (e.key === 'Tab') {
      setCompeteOpen(false);
    }
  };

  const navBtnClass = (active: boolean) =>
    cn(
      'relative grid size-10 place-items-center rounded-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-accent',
      active
        ? 'bg-accent text-white accent-glow'
        : 'pebble-card bg-surface text-ink-2 hover:bg-inset hover:text-ink'
    );

  const tooltipClass =
    'pointer-events-none absolute left-12 z-40 whitespace-nowrap rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-ink opacity-0 shadow-[0_8px_20px_rgba(0,0,0,0.22)] transition-opacity group-hover/rail:opacity-100 group-focus-within/rail:opacity-100';

  const creatorHref = isStreamer ? '/studio/dashboard' : '/creators';
  const creatorLabel = isStreamer ? 'Streamer Studio' : 'Creators';
  const isCreatorActive = isStreamer
    ? pathname.startsWith('/studio')
    : pathname.startsWith('/creators');

  return (
    <aside
      aria-label="Primary rail"
      className="hidden lg:flex lg:w-12 lg:shrink-0 lg:flex-col lg:items-center lg:justify-between lg:py-1"
    >
      <div className="flex flex-col items-center gap-2.5">
        {/* 1. Home */}
        <div className="group/rail relative flex items-center">
          <Link
            to="/"
            aria-label="Home"
            aria-current={pathname === '/' ? 'page' : undefined}
            className={navBtnClass(pathname === '/')}
          >
            <Home className="size-[18px]" strokeWidth={1.75} />
          </Link>
          <span role="tooltip" className={tooltipClass}>
            Home
          </span>
        </div>

        {/* 2. Leaderboards */}
        <div className="group/rail relative flex items-center">
          <Link
            to="/leaderboards"
            aria-label="Leaderboards"
            aria-current={pathname.startsWith('/leaderboards') ? 'page' : undefined}
            className={navBtnClass(pathname.startsWith('/leaderboards'))}
          >
            <Award className="size-[18px]" strokeWidth={1.75} />
          </Link>
          <span role="tooltip" className={tooltipClass}>
            Leaderboards
          </span>
        </div>

        {/* 3. Meta */}
        <div className="group/rail relative flex items-center">
          <Link
            to="/meta"
            aria-label="Meta"
            aria-current={pathname.startsWith('/meta') ? 'page' : undefined}
            className={navBtnClass(pathname.startsWith('/meta'))}
          >
            <Activity className="size-[18px]" strokeWidth={1.75} />
          </Link>
          <span role="tooltip" className={tooltipClass}>
            Meta
          </span>
        </div>

        {/* 4. Compete (Popover) */}
        <div ref={competeContainerRef} className="group/rail relative flex items-center">
          <button
            ref={competeTriggerRef}
            type="button"
            aria-label="Compete"
            aria-haspopup="menu"
            aria-expanded={competeOpen}
            onClick={() => setCompeteOpen((prev) => !prev)}
            onKeyDown={handleCompeteTriggerKeyDown}
            className={navBtnClass(isCompeteActive || competeOpen)}
          >
            <Swords className="size-[18px]" strokeWidth={1.75} />
          </button>
          {!competeOpen ? (
            <span role="tooltip" className={tooltipClass}>
              Compete
            </span>
          ) : null}

          {competeOpen ? (
            <div
              role="menu"
              aria-label="Compete destinations"
              className="pebble-card absolute left-12 top-0 z-50 w-44 space-y-0.5 rounded-[16px] bg-surface p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
            >
              {COMPETE_ITEMS.map((item, idx) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    ref={(el) => {
                      menuRefs.current[idx] = el;
                    }}
                    role="menuitem"
                    to={item.href}
                    onClick={(e) => {
                      e.preventDefault();
                      setCompeteOpen(false);
                      navigate(item.href);
                    }}
                    onKeyDown={(e) => handleMenuKeyDown(e, idx)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                      active
                        ? 'bg-inset text-ink'
                        : 'text-ink-2 hover:bg-inset hover:text-ink'
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* 5. Live */}
        <div className="group/rail relative flex items-center">
          <Link
            to="/live"
            aria-label={liveCount > 0 ? `Live (${liveCount} streaming)` : 'Live'}
            aria-current={pathname.startsWith('/live') ? 'page' : undefined}
            className={navBtnClass(pathname.startsWith('/live'))}
          >
            <Radio className="size-[18px]" strokeWidth={1.75} />
            {liveCount > 0 ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute right-1.5 top-1.5 size-2 rounded-full bg-accent',
                  !prefersReducedMotion && 'animate-pulse'
                )}
              />
            ) : null}
          </Link>
          <span role="tooltip" className={tooltipClass}>
            {liveCount > 0 ? `Live (${liveCount})` : 'Live'}
          </span>
        </div>

        {/* 6. Arena */}
        <div className="group/rail relative flex items-center">
          <Link
            to="/arena"
            aria-label="Arena"
            aria-current={pathname.startsWith('/arena') ? 'page' : undefined}
            className={navBtnClass(pathname.startsWith('/arena'))}
          >
            <Flame className="size-[18px]" strokeWidth={1.75} />
          </Link>
          <span role="tooltip" className={tooltipClass}>
            Arena
          </span>
        </div>

        {/* 7. Creators / Studio */}
        <div className="group/rail relative flex items-center">
          <Link
            to={creatorHref}
            aria-label={creatorLabel}
            aria-current={isCreatorActive ? 'page' : undefined}
            className={navBtnClass(isCreatorActive)}
          >
            {isStreamer ? (
              <Video className="size-[18px]" strokeWidth={1.75} />
            ) : (
              <Sparkles className="size-[18px]" strokeWidth={1.75} />
            )}
          </Link>
          <span role="tooltip" className={tooltipClass}>
            {creatorLabel}
          </span>
        </div>
      </div>

      {/* Bottom pinned: Account & Admin */}
      <div className="mt-6 flex flex-col items-center gap-2.5">
        {isAdmin ? (
          <div className="group/rail relative flex items-center">
            <Link
              to="/admin"
              aria-label="Ops Admin"
              aria-current={pathname.startsWith('/admin') ? 'page' : undefined}
              className={navBtnClass(pathname.startsWith('/admin'))}
            >
              <ShieldCheck className="size-[18px]" strokeWidth={1.75} />
            </Link>
            <span role="tooltip" className={tooltipClass}>
              Admin
            </span>
          </div>
        ) : null}

        <div className="group/rail relative flex items-center">
          <Link
            to="/account"
            aria-label="Account"
            aria-current={pathname.startsWith('/account') ? 'page' : undefined}
            className={navBtnClass(pathname.startsWith('/account'))}
          >
            <User className="size-[18px]" strokeWidth={1.75} />
          </Link>
          <span role="tooltip" className={tooltipClass}>
            Account
          </span>
        </div>
      </div>
    </aside>
  );
}

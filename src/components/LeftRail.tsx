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
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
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
  const prefersReducedMotion = useReducedMotion();
  const competeListId = useId();
  const [competeOpen, setCompeteOpen] = useState(false);
  const [tooltipsHidden, setTooltipsHidden] = useState(false);
  const competeContainerRef = useRef<HTMLDivElement>(null);
  const competeTriggerRef = useRef<HTMLButtonElement>(null);
  const disclosureLinksRef = useRef<Array<HTMLAnchorElement | null>>([]);
  const focusFirstOnOpenRef = useRef(false);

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
    function handleEscTooltips(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setTooltipsHidden(true);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscTooltips);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscTooltips);
    };
  }, []);

  useEffect(() => {
    if (competeOpen && focusFirstOnOpenRef.current) {
      focusFirstOnOpenRef.current = false;
      disclosureLinksRef.current[0]?.focus();
    }
  }, [competeOpen]);

  const handleCompeteTriggerKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusFirstOnOpenRef.current = true;
      setCompeteOpen(true);
    } else if (e.key === 'Escape' && competeOpen) {
      e.preventDefault();
      setCompeteOpen(false);
    }
  };

  const handleDisclosureKeyDown = (
    e: React.KeyboardEvent<HTMLAnchorElement>,
    idx: number
  ) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setCompeteOpen(false);
      competeTriggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      disclosureLinksRef.current[(idx + 1) % COMPETE_ITEMS.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      disclosureLinksRef.current[
        (idx - 1 + COMPETE_ITEMS.length) % COMPETE_ITEMS.length
      ]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      disclosureLinksRef.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      disclosureLinksRef.current[COMPETE_ITEMS.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      setCompeteOpen(false);
    }
  };

  const navBtnClass = (active: boolean) =>
    cn(
      'relative grid size-10 place-items-center rounded-row transition-colors focus-visible:outline-2 focus-visible:outline-accent',
      active
        ? 'bg-accent text-white accent-glow'
        : 'pebble-card bg-surface text-ink-2 hover:bg-inset hover:text-ink'
    );

  const tooltipClass = cn(
    'pointer-events-none absolute left-12 z-40 whitespace-nowrap rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-ink opacity-0 shadow-pop transition-opacity',
    !tooltipsHidden &&
      'group-hover/rail:opacity-100 group-focus-within/rail:opacity-100'
  );

  const isLiveActive = pathname.startsWith('/live');
  const creatorHref = isStreamer ? '/studio/profile' : '/creators';
  const creatorLabel = isStreamer ? 'Streamer Studio' : 'Creators';
  const isCreatorActive = isStreamer
    ? pathname.startsWith('/studio')
    : pathname.startsWith('/creators');

  return (
    <nav
      aria-label="Primary"
      onMouseEnter={() => setTooltipsHidden(false)}
      onFocus={() => setTooltipsHidden(false)}
      className="hidden lg:flex lg:w-12 lg:shrink-0 lg:flex-col lg:items-center lg:justify-between lg:py-1"
    >
      <div className="flex flex-col items-center gap-2.5">
        <div className="group/rail relative flex items-center">
          <Link
            to="/"
            aria-label="Home"
            aria-current={pathname === '/' ? 'page' : undefined}
            className={navBtnClass(pathname === '/')}
          >
            <Home className="size-[18px]" strokeWidth={1.75} />
          </Link>
          <span aria-hidden="true" className={tooltipClass}>
            Home
          </span>
        </div>

        <div className="group/rail relative flex items-center">
          <Link
            to="/leaderboards"
            aria-label="Leaderboards"
            aria-current={pathname.startsWith('/leaderboards') ? 'page' : undefined}
            className={navBtnClass(pathname.startsWith('/leaderboards'))}
          >
            <Award className="size-[18px]" strokeWidth={1.75} />
          </Link>
          <span aria-hidden="true" className={tooltipClass}>
            Leaderboards
          </span>
        </div>

        <div className="group/rail relative flex items-center">
          <Link
            to="/meta"
            aria-label="Meta"
            aria-current={pathname.startsWith('/meta') ? 'page' : undefined}
            className={navBtnClass(pathname.startsWith('/meta'))}
          >
            <Activity className="size-[18px]" strokeWidth={1.75} />
          </Link>
          <span aria-hidden="true" className={tooltipClass}>
            Meta
          </span>
        </div>

        <div ref={competeContainerRef} className="group/rail relative flex items-center">
          <button
            ref={competeTriggerRef}
            type="button"
            aria-label="Compete"
            aria-expanded={competeOpen}
            aria-controls={competeListId}
            onClick={() => setCompeteOpen((prev) => !prev)}
            onKeyDown={handleCompeteTriggerKeyDown}
            className={navBtnClass(isCompeteActive || competeOpen)}
          >
            <Swords className="size-[18px]" strokeWidth={1.75} />
          </button>
          {!competeOpen ? (
            <span aria-hidden="true" className={tooltipClass}>
              Compete
            </span>
          ) : null}

          {competeOpen ? (
            <ul
              id={competeListId}
              className="pebble-card absolute left-12 top-0 z-50 w-44 space-y-0.5 rounded-menu bg-surface p-1.5 shadow-pop"
            >
              {COMPETE_ITEMS.map((item, idx) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      ref={(el) => {
                        disclosureLinksRef.current[idx] = el;
                      }}
                      to={item.href}
                      onClick={() => setCompeteOpen(false)}
                      onKeyDown={(e) => handleDisclosureKeyDown(e, idx)}
                      className={cn(
                        'flex items-center gap-2.5 rounded-row px-2.5 py-2 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                        active
                          ? 'bg-inset text-ink'
                          : 'text-ink-2 hover:bg-inset hover:text-ink'
                      )}
                    >
                      <Icon className="size-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>

        <div className="group/rail relative flex items-center">
          <Link
            to="/live"
            aria-label={liveCount > 0 ? `Live (${liveCount} streaming)` : 'Live'}
            aria-current={isLiveActive ? 'page' : undefined}
            className={navBtnClass(isLiveActive)}
          >
            <Radio className="size-[18px]" strokeWidth={1.75} />
            {liveCount > 0 ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute right-1.5 top-1.5 size-2 rounded-full',
                  isLiveActive ? 'bg-white' : 'bg-accent',
                  !prefersReducedMotion && 'animate-pulse'
                )}
              />
            ) : null}
          </Link>
          <span aria-hidden="true" className={tooltipClass}>
            {liveCount > 0 ? `Live (${liveCount})` : 'Live'}
          </span>
        </div>

        <div className="group/rail relative flex items-center">
          <Link
            to="/arena"
            aria-label="Arena"
            aria-current={pathname.startsWith('/arena') ? 'page' : undefined}
            className={navBtnClass(pathname.startsWith('/arena'))}
          >
            <Flame className="size-[18px]" strokeWidth={1.75} />
          </Link>
          <span aria-hidden="true" className={tooltipClass}>
            Arena
          </span>
        </div>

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
          <span aria-hidden="true" className={tooltipClass}>
            {creatorLabel}
          </span>
        </div>
      </div>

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
            <span aria-hidden="true" className={tooltipClass}>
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
          <span aria-hidden="true" className={tooltipClass}>
            Account
          </span>
        </div>
      </div>
    </nav>
  );
}

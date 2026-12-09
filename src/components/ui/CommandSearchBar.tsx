import { Search, Send, Sparkles, Swords, Tv, Users } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export interface OmniSearchItem {
  id: string;
  label: string;
  sublabel?: string;
  category: 'player' | 'clan' | 'streamer';
  href: string;
}

export interface CommandSearchBarProps {
  onSearch?: (query: string) => void;
  items?: OmniSearchItem[];
  className?: string;
}

const CYCLING_PLACEHOLDERS = [
  'Track player <IGN>',
  'Track player Rofl',
  'Search clans, streamers, or User ID...',
];

// Live omni-search debounce (250ms) and AbortController request cancellation
// will live in the TopHeader search fetch hook, passing resolved `items` here.
export function CommandSearchBar({
  onSearch,
  items = [],
  className = '',
}: CommandSearchBarProps) {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const listboxId = useId();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (prefersReducedMotion || focused) return;
    const interval = window.setInterval(() => {
      setPlaceholderIdx((prev) => (prev + 1) % CYCLING_PLACEHOLDERS.length);
    }, 3600);
    return () => window.clearInterval(interval);
  }, [prefersReducedMotion, focused]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setFocused(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const trimmed = query.trim();
  const filtered =
    trimmed.length > 0
      ? items
          .filter(
            (item) =>
              item.label.toLowerCase().includes(trimmed.toLowerCase()) ||
              (item.sublabel?.toLowerCase().includes(trimmed.toLowerCase()) ?? false)
          )
          .slice(0, 6)
      : [];

  const isOpen = focused && trimmed.length > 0;
  // Total options = filtered items + 1 direct "Track player <query>" fallback option
  const totalOptions = isOpen ? filtered.length + 1 : 0;

  const getOptionId = (idx: number) => `${listboxId}-option-${idx}`;
  const activeDescendantId =
    isOpen && activeIndex >= 0 && activeIndex < totalOptions
      ? getOptionId(activeIndex)
      : undefined;

  const submitDirectSearch = () => {
    if (!trimmed) return;
    setFocused(false);
    setActiveIndex(-1);
    if (onSearch) {
      onSearch(trimmed);
      return;
    }
    navigate(`/p/${encodeURIComponent(trimmed)}`);
  };

  const selectOptionAt = (idx: number) => {
    if (idx >= 0 && idx < filtered.length) {
      const selected = filtered[idx];
      setFocused(false);
      setActiveIndex(-1);
      setQuery('');
      navigate(selected.href);
      return;
    }
    submitDirectSearch();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    if (isOpen && activeIndex >= 0 && activeIndex < totalOptions) {
      selectOptionAt(activeIndex);
      return;
    }
    submitDirectSearch();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setFocused(false);
        setActiveIndex(-1);
        inputRef.current?.focus();
      }
      return;
    }

    if (e.key === 'Tab') {
      setFocused(false);
      setActiveIndex(-1);
      return;
    }

    if (!isOpen || totalOptions === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % totalOptions);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
    }
  };

  const categoryIcon = (cat: OmniSearchItem['category']) => {
    if (cat === 'clan') return <Users className="size-3.5 text-ink-2" />;
    if (cat === 'streamer') return <Tv className="size-3.5 text-ink-2" />;
    return <Swords className="size-3.5 text-ink-2" />;
  };

  return (
    <div
      ref={containerRef}
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node)) {
          setFocused(false);
          setActiveIndex(-1);
        }
      }}
      className={`relative w-full max-w-[380px] ${className}`.trim()}
    >
      <form
        onSubmit={handleSubmit}
        role="search"
        aria-label="Omni-search players, clans, and streamers"
        className="pebble-card flex h-9 w-full items-center gap-2 rounded-full bg-surface pl-1 pr-1.5"
      >
        {/* Single 28px gradient spark orb — the only CSS gradient permitted */}
        <span
          aria-hidden="true"
          className="grid size-7 shrink-0 place-items-center rounded-full text-white"
          style={{
            background:
              'linear-gradient(135deg, #4ade80 0%, #f472b6 36%, #a855f7 68%, #ff5733 100%)',
          }}
        >
          <Sparkles className="size-3.5" strokeWidth={2} />
        </span>

        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendantId}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setFocused(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder={CYCLING_PLACEHOLDERS[placeholderIdx]}
          aria-label="Search Critical Ops player IGN, User ID, clan, or streamer"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink placeholder:text-ink-2 focus:outline-none"
        />

        <button
          type="submit"
          aria-label="Submit search"
          className="grid size-7 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-inset hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          {trimmed ? (
            <Send className="size-3.5" strokeWidth={1.75} />
          ) : (
            <Search className="size-3.5" strokeWidth={1.75} />
          )}
        </button>
      </form>

      {isOpen ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Search suggestions"
          className="pebble-card absolute left-0 right-0 top-11 z-50 space-y-0.5 overflow-hidden rounded-[18px] bg-surface p-1.5 ring-1 ring-ink/10"
        >
          {filtered.map((item, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <li
                key={`${item.category}-${item.id}`}
                id={getOptionId(idx)}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectOptionAt(idx);
                }}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-left transition-colors ${
                  isSelected ? 'bg-inset' : 'hover:bg-inset'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-inset">
                    {categoryIcon(item.category)}
                  </span>
                  <span className="truncate text-[13px] font-medium text-ink">
                    {item.label}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] capitalize text-ink-2">
                  {item.sublabel ?? item.category}
                </span>
              </li>
            );
          })}

          <li
            id={getOptionId(filtered.length)}
            role="option"
            aria-selected={activeIndex === filtered.length}
            onMouseEnter={() => setActiveIndex(filtered.length)}
            onMouseDown={(e) => {
              e.preventDefault();
              selectOptionAt(filtered.length);
            }}
            className={`mt-0.5 flex w-full cursor-pointer items-center justify-between rounded-[12px] px-3 py-2 text-left text-[12px] text-ink transition-colors ${
              activeIndex === filtered.length
                ? 'bg-skeleton/80'
                : 'bg-inset hover:bg-skeleton/70'
            }`}
          >
            <span className="text-ink-2">
              Track player <strong className="font-semibold text-ink">{trimmed}</strong>
            </span>
            <span className="text-[11px] text-ink-2">Enter ↵</span>
          </li>
        </ul>
      ) : null}
    </div>
  );
}

# DESIGN.md — CopsHub "FleetX" Soft-Tactile Dashboard System

Reference: **FleetX** Soft-Tactile Dashboard System adapted for **CopsHub** (`copshub.in`), with Neutral Dark (`data-theme="dark"`) as default and Light (`data-theme="light"`) toggle.

---

## 1. Design Philosophy & Hard Rules

- **Soft, tactile pebble cards:** Depth comes from tonal layering (`--surface` on `--app`, `--inset` inside `--surface`) and a faint top inner highlight (`inset 0 1px 0 var(--border-highlight)`), not hard borders.
- **No hard borders:** `border-white/[0.08]` and dark strokes on inner cards are retired.
- **Max-3-accent rule:** Keep 90% of every viewport neutral. Page content is strictly capped at **max 3 accent highlights per viewport** (e.g., Home = `Track` hero keyword + 1 focus chart bar + 1 primary CTA). Persistent shell chrome (active Left Rail icon, Live indicator dot, notification badge, `CommandSearchBar` spark orb) is exempt.
- **Single-gradient rule:** Zero CSS `linear-gradient`, `radial-gradient`, or `conic-gradient` anywhere in the app **except** the 28px spark orb inside `CommandSearchBar`.
  - *Allowed ambient lighting (dark mode only):* Single-hue `box-shadow` glow (`0 0 24px rgba(255, 87, 51, 0.35)`) on `.accent-glow` (active rail icon & focus chart bar), and a solid blurred disc (`bg-accent/12 blur-3xl rounded-full pointer-events-none`) behind the floating Hero Visual.
- **Chart palette rule:** Use `--chart-lavender`, `--chart-periwinkle`, and `--chart-sage` inside `.hatch-track` tracks; ONLY the single top/focus bar uses `--accent` / `--accent-btn-bg`. **Chart text never sits directly on pastel bars** — bar labels sit below the track on `bg-surface`/`bg-inset`, and value pills sit inside `bg-surface`.
- **Skeleton-first loading:** Replace spinners with layout-matched `SkeletonBlock` placeholders.
- **Zero `dark:` prefixes:** Components use semantic Tailwind v4 tokens (`bg-app`, `bg-surface`, `bg-inset`, `text-ink`, `text-ink-2`, `bg-accent`, `text-accent`, `text-accent-text`, `bg-accent-btn`, `text-accent-btn-fg`).

---

## 2. Color Tokens & Radii

### Dark Theme (`[data-theme="dark"]`, Default)

| Token | Value | Use |
|---|---|---|
| `--stage` | `#08080a` | Outer backdrop behind frame |
| `--app` | `#111113` | `AppShell` canvas (never applied to `html`/`body`) |
| `--surface` | `#1a1a1e` | Pebble cards, nav pills, inputs |
| `--inset` | `#222227` | Spec rows, icon tiles, list sub-cards |
| `--skeleton` | `#2a2a30` | Loading placeholders |
| `--ink` | `#f4f4f5` | Primary headings, metric values |
| `--ink-2` | `#9b9ba3` | Labels, captions, secondary metadata |
| `--accent` | `#ff5733` | Large display text (`>=24px`/`>=19px bold`), non-text icons, focus bar |
| `--accent-text` | `#ff7857` | Small (`<18px`) accent text, links, warnings |
| `--accent-btn-bg` | `#ff5733` | Primary CTA button / labeled focus bar fill |
| `--accent-btn-fg` | `#111111` | Text on `--accent-btn-bg` |
| `--chart-lavender` | `#6f6d96` | Chart bar 1 |
| `--chart-periwinkle` | `#6c7596` | Chart bar 2 |
| `--chart-sage` | `#6e9168` | Chart bar 3 & win indicator dot |
| `--border-highlight` | `rgba(255, 255, 255, 0.06)` | Top `inset 0 1px 0` card highlight |
| `--hatch-line` | `rgba(255, 255, 255, 0.06)` | Diagonal hatch line color |
| `--hatch-bg` | `#1d1d21` | Hatched track background |

### Light Theme (`[data-theme="light"]`)

| Token | Value | Use |
|---|---|---|
| `--stage` | `#e9e7e6` | Outer backdrop behind frame |
| `--app` | `#ededed` | `AppShell` canvas |
| `--surface` | `#fafafa` | Pebble cards, nav pills, inputs |
| `--inset` | `#f2f2f2` | Spec rows, icon tiles, list sub-cards |
| `--skeleton` | `#e4e4e6` | Loading placeholders |
| `--ink` | `#111111` | Primary headings, metric values |
| `--ink-2` | `#6b6b6b` | Labels, captions, secondary metadata |
| `--accent` | `#f04a2b` | Large display text (`>=24px`/`>=19px bold`), non-text icons |
| `--accent-text` | `#c43214` | Small (`<18px`) accent text, links, warnings |
| `--accent-btn-bg` | `#c43214` | Primary CTA button / labeled focus bar fill |
| `--accent-btn-fg` | `#ffffff` | Text on `--accent-btn-bg` |
| `--chart-lavender` | `#b9b8d0` | Chart bar 1 |
| `--chart-periwinkle` | `#b7bcd0` | Chart bar 2 |
| `--chart-sage` | `#b5cdb0` | Chart bar 3 & win indicator dot |
| `--border-highlight` | `rgba(255, 255, 255, 0.8)` | Top `inset 0 1px 0` card highlight |
| `--hatch-line` | `rgba(0, 0, 0, 0.06)` | Diagonal hatch line color |
| `--hatch-bg` | `#f0f0f0` | Hatched track background |

### Radii & Typography

- **Font:** `Outfit` (`400; 500; 600; 700`) via Google Fonts, `JetBrains Mono` for numeric/ID code spans.
- **Radii & Shadow:** `--radius-frame: 28px`, `--radius-card: 22px`, `--radius-menu: 16px`, `--radius-row: 14px`, `--shadow-pop: 0 12px 32px rgba(0, 0, 0, 0.26)`.
- **Transitions:** `transition: color 200ms ease` on `body` (no background), `transition: background-color 200ms ease, color 200ms ease` on `.pebble-card`.

---

## 3. WCAG AA Contrast Matrix

All `<18px` body/label text tokens meet `>= 4.5:1` contrast against every surface they appear on:

| Foreground Token | Theme | vs `--app` | vs `--surface` | vs `--inset` |
|---|---|---:|---:|---:|
| `--ink` (`#f4f4f5`) | Dark | **17.10:1** | **15.81:1** | **14.52:1** |
| `--ink-2` (`#9b9ba3`) | Dark | **6.77:1** | **6.26:1** | **5.75:1** |
| `--accent-text` (`#ff7857`) | Dark | **7.25:1** | **6.70:1** | **6.15:1** |
| `--ink` (`#111111`) | Light | **16.01:1** | **18.01:1** | **16.79:1** |
| `--ink-2` (`#6b6b6b`) | Light | **4.54:1** | **5.11:1** | **4.76:1** |
| `--accent-text` (`#c43214`) | Light | **4.70:1** | **5.28:1** | **4.93:1** |

- **Text on Accent Surfaces:**
  - Never place `<18px` white text on `#ff5733` (`3.16:1`) or `#f04a2b` (`3.53:1`).
  - All accent CTA buttons use `bg-accent-btn` + `text-accent-btn-fg`:
    - Dark: `#111111` on `#ff5733` = **5.95:1** (passes AA).
    - Light: `#ffffff` on `#c43214` = **5.51:1** (passes AA).
  - Icon-only active Left Rail button (`40px` squircle) uses `bg-accent` (`#ff5733` / `#f04a2b`) with white icon (`>= 3:1` non-text UI graphics).

### Chart-Colour Contrast Reference (Why Chart Text Never Sits on Pastel Bars)

| Chart Fill Token | Theme | `--ink` on Fill | `--ink-2` on Fill |
|---|---|---:|---:|
| `--chart-lavender` (`#6f6d96`) | Dark | 4.47:1 (fail) | 1.77:1 (fail) |
| `--chart-periwinkle` (`#6c7596`) | Dark | 4.23:1 (fail) | 1.68:1 (fail) |
| `--chart-sage` (`#6e9168`) | Dark | 3.28:1 (fail) | 1.30:1 (fail) |
| `--chart-lavender` (`#b9b8d0`) | Light | 9.69:1 | 2.75:1 (fail) |
| `--chart-periwinkle` (`#b7bcd0`) | Light | 9.90:1 | 2.81:1 (fail) |
| `--chart-sage` (`#b5cdb0`) | Light | 10.97:1 | 3.11:1 (fail) |

Because dark-theme pastel bars fall below `4.5:1` for `--ink` and both themes fail for `--ink-2`, `HatchedBarChart` renders bar labels below the track on `bg-surface`/`bg-inset` and renders value pills inside `bg-surface` (`15.81:1`–`18.01:1`).

---

## 4. Deviations from Original FleetX Video Reference

1. **WCAG AA Accent Tokens (`--accent-text`, `--accent-btn-bg`, `--accent-btn-fg`):**
   The original FleetX reference used a single `#f04a2b` token for both large graphics and small text/buttons, which fails WCAG AA (`4.5:1`) for `<18px` text on light surfaces (`3.53:1`) and white text on `#ff5733` (`3.16:1`). We added `--accent-text` (`#ff7857` dark / `#c43214` light) for small accent text/warnings and `--accent-btn-bg`/`--accent-btn-fg` (`#ff5733`+`#111111` dark / `#c43214`+`#ffffff` light) for labeled accent fills.
2. **Transparent `html`, `body`, and `#root` for OBS Overlays & Embeds:**
   Instead of painting `--app` on `<body>`, `html`, `body`, and `#root` remain `background-color: transparent` and `bg-app text-ink` is scoped to `AppShell` (which sets `html[data-shell]` for `--stage` backdrop and `color-scheme`). All 8 `/overlay/*` routes render transparent with zero shell/analytics; all 3 `/embed/*` routes have no shell, no analytics, and an intentionally opaque `#0A0D12` card filling the iframe (`min-h-screen w-full`).
3. **Gradient-Free `.hatch-track`:**
   Instead of `repeating-linear-gradient`, `.hatch-track::before` uses `background-color: var(--hatch-line)` clipped with an inline SVG `mask-image` (`border-radius: inherit`), preserving theme reactivity in both dark and light modes while strictly obeying the single-gradient rule.
4. **Solid Ambient Glow Behind Hero Visual:**
   Instead of a CSS `radial-gradient` behind the floating Hero Visual, dark mode uses a solid blurred disc (`bg-accent/12 blur-3xl rounded-full pointer-events-none`) so the `CommandSearchBar` spark orb remains the sole CSS gradient in the codebase.

---

## 6. Components

### 6.1 `PebbleCard`
Rounded `22px` (`14px` when `inset`) surface container using `.pebble-card` (`inset 0 1px 0 var(--border-highlight)`), zero hard borders.

### 6.2 `CommandSearchBar`
`380×36px` centered pill with the sole 28px gradient spark orb, accessible `combobox`/`listbox` omni-search, keyboard navigation (`Up`/`Down`/`Enter`/`Escape`/`Tab`), and `useReducedMotion`-aware placeholder cycling.

### 6.3 `KpiCard`
2×2 metric tile with 36px `bg-inset` icon container, circular `↗` drill-down button (`aria-label` + `focus-visible` ring), `13px` `text-ink-2` label, and `24px` `tabular-nums` value with `motion` cross-fade.

### 6.4 `SpecRow`
Full-width `14px`-rounded `bg-inset` pill row (`[icon] Label ... Value`), with optional `highlightValue` (`text-accent-text`).

### 6.6 `HatchedBarChart`
Vertical rounded bars inside `.hatch-track` hatched tracks. Pastel palette (`--chart-lavender`, `--chart-periwinkle`, `--chart-sage`) for non-focus bars; only `highlightIndex` uses `bg-accent-btn` + `text-accent-btn-fg` + `.accent-glow` (dark mode).

### 6.9 `StatusPill`
Compact `11px` pill (`bg-inset`) for list rows and status metadata:
- `win`: `--chart-sage` dot + `text-ink`
- `loss`: neutral hollow dot (`bg-ink-2/40`) + `text-ink-2` (no accent)
- `warn`: `text-accent-text` (reserved for actionable alerts/warnings)
- `neutral`: `text-ink-2`
- **Rule:** Repeated list pills (such as match history or leaderboard rows) must **never** use accent color so the max-3-accent viewport budget is preserved.

---

## 8.1 Dark Mode & Status

- **Neutral Dark Default (`[data-theme="dark"]`):** `#111113` canvas (`--app`), `#1a1a1e` raised cards (`--surface`), `#222227` inset rows (`--inset`), `#08080a` outer stage (`--stage`).
- **Elevation:** Soft grey drop shadows are replaced by `inset 0 1px 0 rgba(255, 255, 255, 0.06)` (`--border-highlight`).
- **Accent Glow:** `[data-theme="dark"] .accent-glow` applies `box-shadow: 0 0 24px rgba(255, 87, 51, 0.35)` strictly on the active Left Rail icon and the single focus bar in `HatchedBarChart`.
- **Theme Sync & Rollout Gate:** `useTheme` (`src/hooks/useTheme.ts`) uses `useSyncExternalStore` backed by `document.documentElement.dataset.theme`, persists to `localStorage` (`copshub-theme`) in `try/catch`, syncs across tabs via `storage` events, and updates `meta[name="theme-color"]`. Light theme is gated behind build-time flag `VITE_ENABLE_LIGHT_THEME` (default off until the Phase 3 gate, when light mode flips on across all migrated views).


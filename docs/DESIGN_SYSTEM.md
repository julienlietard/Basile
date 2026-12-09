# Design system — Basile Graphite

Sober luxury, in the spirit of Apple's apps: few elements, precise hairlines, continuous corners,
movements that settle like real objects. Albion is evoked through its own material (official item
icons, the character's real gear and vitals), a champagne accent and the obsidian mark — never
parchment, gilding or glow.

## Themes

Dark (graphite) and light (porcelain: cool neutrals, never cream). Settings → Apparence offers
Auto / Clair / Sombre; Auto follows Windows. The choice lives in `localStorage`
(`src/core/stores/appearance.ts`, device preference, not in backups), is painted on
`<html data-theme>` before the first render, cross-fades with the View Transitions API, and
drives the native title bar (Auto hands the window back to Windows).

## Tokens (`src/styles/tokens.css`)

| Token | Dark | Light | Tailwind |
| --- | --- | --- | --- |
| Background / sidebar | `#0E0F12` / `#121316` | `#F2F2F5` / `#EBEBEF` | `bg-bg`, `bg-sidebar` |
| Surface / raised / hover | `#16171B` / `#1E2025` / `#272A30` | `#FFFFFF` / `#F7F7F9` / `#ECECF0` | `bg-surface`… |
| Strokes (translucent) | white 11 % / 6.5 % | ink 12 % / 7.5 % | `border-line`, `border-line-subtle` |
| Text primary / secondary / muted | `#F3F2EF` / `#A7A9B0` / `#82858E` | `#16171A` / `#54575E` / `#6C6F77` | `text-fg`… |
| Primary (actions, active, links, focus) | `#5EA4FF` text, `#2B74DB` fill | `#0A64D2` | `text-primary`, `bg-primary-fill`, `bg-primary-soft` |
| Secondary (Albion: tiers, medallion, sky, favourites, money) | `#CBAB7A` | `#8A6834` | `text-secondary`, `bg-secondary-soft` |
| Info (gathered automatically, coming soon) | `#A993FA` | `#6A4BD6` | `text-info`, `bg-info-soft` |
| Basil (assistant leaf) | `#6FBF8A` | `#3B8A56` | `fill-basil` |
| Success / Warning / Danger | `#5AA883` / `#D9A95C` / `#D4716B` | `#2C7A57` / `#9A640F` / `#B2433C` | |
| Health / Energy | `#CF625B` / `#5F95DC` | `#C3443D` / `#2F6FC0` | `bg-health`, `bg-energy` |
| Elevation | top-edge highlight; long soft shadow for floats | soft shadows | `shadow-panel`, `shadow-float` |
| Chart series 1–8 | dataviz dark steps | dataviz light steps | `var(--bn-series-n)` |

Text colours reach 4.5:1 on surfaces in both themes; vitals and series reach 3:1. Hex values live
only in `tokens.css`; components use the utilities.

## Shape

- Badges have one tone per meaning: primary (active, in progress), secondary (Albion content),
  info (automatic, planned), success / warning / danger, neutral.
- Radii by hierarchy: `rounded-chip` < `rounded-control` < `rounded-panel`; badges and filters are
  capsules (`rounded-full`).
- **Squircles**: where the webview supports `corner-shape` (WebView2 / Chromium 139+), these radii
  become continuous corners and grow (9 / 14 / 26 px instead of 6 / 9 / 16) so they read the same.
  Anything else that should be a squircle takes `data-squircle`.
- Strokes: one hairline (`border-line-subtle`) on panels, controls and floating layers.

## Typography

- **Instrument Sans** only (UI 14 px base). Display sizes (`font-display`) are the same family set
  tight (−0.028 em): page titles, the character name, figures that matter.
- Sentence case everywhere. No all-caps labels. Numbers use `tabular`.

## Motion

- Curves: `ease-bn` (soft deceleration, state changes) and `ease-spring` (a CSS `linear()`
  spring with a slight overshoot, for things that move or appear).
- One movement per screen change: content rises 8 px out of a light blur (`animate-page-in`).
- The sidebar's active pill glides between entries; segmented controls and switches spring;
  buttons sink slightly when pressed; dialogs and menus settle in with scale and blur.
- `prefers-reduced-motion`: durations drop to zero, the assistant stops blinking and following.

## Layout

- Fixed sidebar 252 px: wordmark, profile switcher, groups, settings.
- Content: left-aligned page in a centred column (max 1180 px, 40 px side padding).
- Dashboard: character hero (medallion, name, emblem, vitals, worn gear), then 1 or 2 columns.

## Albion visuals (`src/modules/character/visuals.tsx`)

- Official item icons wherever an item is named (market, builds, banks, worn gear, fame kinds).
- Character medallion: round frame with a champagne ring, weapon in hand or the initial.
- Guild emblem: shield with the guild monogram, coloured by a stable `--bn-series-*` per guild;
  never presented as the official crest.
- Worn gear: compact copy of the in-game equipment window (same 3 × 4 layout as builds).

## Scenery (`src/components/layout/Scenery.tsx`)

Each screen opens on a horizon band (196 px, `--bn-scenery-height`) drawn as hairline ink: the
five biomes of the Royal Continent — Lymhurst forest, Fort Sterling mountains, Martlock
highlands, Bridgewatch steppe, Thetford swamp (`biomes.ts` maps sections to biomes).
- Cut-paper layers: each ridge is filled with the page background so nearer ones hide farther
  ones; only the strokes are translucent (`--bn-scenery-far/mid/near`, one set per theme).
- Light theme: a sun and drifting clouds. Dark theme: a crescent moon and a few stars.
- The panorama continues to the left as a mirror image, so the band stays whole at any width;
  it fades out toward the content. Clouds and two birds are the only moving parts.

## Assistant bubble (`src/modules/assistant`)

A squircle bubble at the bottom right with a minimal face: two capsule eyes that blink at an
irregular pace and follow the pointer by a pixel or two, a smile, a basil leaf (Basile = basil).
It breathes imperceptibly, smiles on hover, looks up when opened. No AI yet (postponed): the card
only announces it and says nothing is sent. It can be hidden there or in Settings → Apparence.

## Behaviour

- Focus: 2 px accent outline, always visible for keyboard users.
- States: every async block has loading, empty (with an action), and error (with retry) states.
- Toasts confirm actions with the same verb as the button ("Profil créé").

## Components (`src/components`)

`ui/`: Button (primary, secondary, ghost, danger), Field (Input, Textarea, Select), Panel /
PanelHeader, Badge, Progress, Dialog / ConfirmDialog, Menu, SegmentedControl, Switch.
`feedback/`: LoadingState, EmptyState, ErrorState, Toaster, ErrorBoundary.

# Design system — Basile Obsidian

Premium, quiet, dense where useful. Inspired by Linear / Arc / Notion; Albion is evoked with
restraint (the obsidian shard mark, a bronze accent, a serif for titles) — never parchment, gilding
or glow.

## Tokens (`src/styles/tokens.css`)

| Token | Value | Tailwind |
| --- | --- | --- |
| Background | `#111318` | `bg-bg` |
| Surface | `#191D24` | `bg-surface` |
| Surface raised | `#202631` | `bg-surface-raised` |
| Surface hover | `#29313D` | `bg-surface-hover` |
| Border | `#303744` | `border-line` (`border-line-subtle` = `#252B36`) |
| Text primary / secondary / muted | `#E9E6DF` / `#A3AAB5` / `#747D8A` | `text-fg`, `text-fg-secondary`, `text-fg-muted` |
| Accent bronze | `#B99A68` | `bg-accent`, `text-accent`, `bg-accent-soft` |
| Success / Warning / Danger | `#4F9B79` / `#D3A45F` / `#C56A6A` | `text-success` … `bg-danger-soft` |

Hex values live only in `tokens.css`. Components use the Tailwind utilities above.

## Typography

- **Instrument Sans** (UI, 14 px base). Compact, good with French diacritics.
- **Fraunces** (`font-display`) only for page titles, the wordmark and the character name on the
  dashboard — the one memorable element. Weight 500, optical sizing on.
- Sentence case everywhere. No all-caps labels. Numbers use `tabular` (tabular figures).

## Layout

- Fixed sidebar 248 px: wordmark, profile switcher, "Mon aventure", "Modules prévus", settings.
- Content: left-aligned page in a centred column (max 1180 px, 40 px side padding).
- Panels: `rounded-panel` (10 px), subtle border, no shadow. Controls: `rounded-control` (6 px).
  Floating layers (menus, dialogs, toasts) are the only elements with shadows.
- Dashboard: 1 column, 2 columns from 1280 px.

## Behaviour

- Active nav item: raised surface + bronze bar + bronze icon.
- Focus: 2 px bronze outline, always visible for keyboard users.
- Motion: 140 ms colour transitions, fade/scale-in for dialogs; disabled with
  `prefers-reduced-motion`.
- States: every async block has loading, empty (with an action), and error (with retry) states.
- Toasts confirm actions with the same verb as the button ("Profil créé").

## Components (`src/components`)

`ui/`: Button (primary, secondary, ghost, danger), Field (Input, Textarea, Select with label, hint,
error), Panel/PanelHeader, Badge, Progress, Dialog/ConfirmDialog, Menu.
`feedback/`: LoadingState, EmptyState, ErrorState, Toaster, ErrorBoundary.
`layout/`: Sidebar, ProfileSwitcher, Page/PageHeader.

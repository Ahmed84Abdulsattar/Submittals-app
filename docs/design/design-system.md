# Design system

Source of truth: `docs/branding/brand-notes.md`. Tokens live in `packages/ui/src/tokens.css` (Tailwind 4 `@theme`) and
are mirrored in `packages/ui/src/tokens.ts`. `tokens.contrast.test.ts` parses the CSS and fails if a pair drops below AA.
The app ships the light theme; the dark theme is ready (`<html data-theme="dark">`).

## Colour
Raw palette (static, identical in both themes)

| Token | Hex | Use |
|---|---|---|
| `slate` | #122023 | text, primary button, app bar |
| `aqua` | #9EF3EE | accent on slate only: active nav, dark-surface focus ring, dark primary button, tints on light |
| `white` | #FFFFFF | cards |
| `grey` | #A2ACAB | decorative dividers, disabled |
| `steel` | #6F8695 | control borders, icons |
| `sky` | #8BA8C8 | chart series (Material) |
| `surface` | #F4F6F6 | light page background |
| `chart-coral/teal/periwinkle/ocean/sand/cream` | #FF6666 #157A6E #91A6FF #208AAE #BAB1A0 #F5F2B8 | charts and status badges only |

Semantic tokens (switch with the theme; Tailwind utilities in brackets)

| Variable | Light | Dark | Utility |
|---|---|---|---|
| `--bg-page` | #F4F6F6 | #122023 | `bg-page` |
| `--bg-card` | #FFFFFF | #1B2D31 | `bg-card` |
| `--fg` / `--fg-muted` | slate / slate 70% | white / white 70% | `text-fg` / `text-fg-muted` |
| `--control-border` | steel | steel | `border-control` |
| `--primary`, `--on-primary`, `--primary-hover-fg` | slate, white, aqua | aqua, slate, slate | `bg-primary text-on-primary hover:text-primary-hover-fg` |
| `--focus` | slate | aqua | `.ui-focus` class (2px ring) |
| `--bg-selected` / `--bg-hover` / `--bg-subtle` | aqua 25% / slate 4% / slate 5% | aqua 15% / white 6% / white 8% | `bg-selected` etc. |
| `--status-approved/rejected/review/neutral` (+ `-bg` tints) | teal / coral / ocean / steel | same | `border-approved bg-approved-tint` etc. |
| `--status-nosub` (NS), `--status-info` (E), `--status-terminated` (TR) (+ `-bg` tints) | sand / periwinkle / slate | sand / periwinkle / grey | `border-dashed border-nosub bg-nosub-tint`, `border-info bg-info-tint`, `border-terminated bg-terminated-tint`; text is always `text-fg` (fg and fg-muted on each tint checked at 4.5:1 in both themes by `tokens.contrast.test.ts`) |
| `--series-primary` / `--series-secondary` | slate / sky | white / sky | chart series Shop Drawings / Material |

Status colours: approved = teal, rejected (revise and resubmit) = coral, under review = ocean. Badges use a tint, a status-coloured
border, slate text and an icon. Codes and labels are project data; components take a `StatusDescriptor {code, label, tone}`.

## Typography
Poppins (self-hosted `@fontsource/poppins`), fallback Calibri then system sans. Weights 300, 400, 500, 600 only (Tailwind default weights removed).
Scale: 12 `text-xs`, 14 `text-sm` (body in dense UI), 16 `text-base`, 20 `text-xl`, 24 `text-2xl`, 32 `text-3xl`, 40 `text-4xl` (KPI numbers). Line height 1.5 body, 1.2 headings.
Inputs use 16px so mobile browsers do not zoom. Headings semibold, labels medium.

## Spacing, radius, shadow, motion
Spacing: Tailwind 4px step (`--spacing`). Card padding 16 (20 from `sm`). Touch targets at least 44px (`min-h-11`), small buttons 36px.
Radius: `rounded-sm` 4, `rounded-md` 8 (controls), `rounded-lg` 12 (cards, dialogs), `rounded-full` (badges). Shadows: `shadow-card`, `shadow-overlay` only.
Motion is short (150 to 200ms) and disabled under `prefers-reduced-motion` (`.ui-motion`).

## Iconography
Inline SVG set in `packages/ui/src/icons/icon.tsx` (24px grid, 1.75px stroke, `currentColor`). No icon font, no CDN. Icons are decorative (`aria-hidden`) unless given a `title`.

## Data-viz palette
Status charts: approved teal, rejected coral, under review ocean. Series: Shop Drawings slate, Material sky. Unnamed categories (disciplines): slate, ocean, sand, teal, periwinkle, sky, cream.
Lines differ by dash pattern as well as colour; legends are text; every chart has a "Show as table" fallback. Target lines are dashed slate/white with a text label.
Library: recharts (npm, bundled, no CDN), wrapped by `DonutChart`, `BarChart`, `ProgressChart` so screens never import it.

## Contrast (WCAG 2.1 AA), measured by the test
Text needs 4.5, UI parts and focus rings 3.

| Pair | Light | Dark |
|---|---|---|
| fg on page / card | 15.41 / 16.71 | 16.71 / 14.32 |
| fg-muted on page / card | 5.99 / 6.23 | 8.77 / 7.82 |
| fg on selected row / hover | 15.68 / 15.48 | 9.46 / 11.99 |
| on-primary on primary | 16.71 | 13.14 |
| primary-hover-fg on primary | 13.14 | 13.14 |
| fg on approved / rejected / review / neutral tint | 14.17 / 13.56 / 14.46 / 14.64 | 9.70 / 10.09 / 8.59 / 8.38 |
| control border on card / page (3 needed) | 3.80 / 3.51 | 3.76 / 4.39 |
| focus ring on card / page (3 needed) | 16.71 / 15.41 | 11.26 / 13.14 |
| aqua on slate | 13.14 | |
| aqua on white (never used as text) | 1.27 | |

Also verified in a real browser: axe-core (including colour contrast) reports zero violations on all 62 stories in light and dark.

## Do and don't
- Do use semantic utilities (`bg-card`, `text-fg-muted`); do keep slate, aqua and white dominant on every screen.
- Do pair every status colour with an icon and text. Do give inputs a visible label.
- Don't use aqua as text or an outline on white. Don't use support colours outside charts and status badges. Don't use weights above 600.
- Don't hard-code hex values or pixel font sizes in components; use tokens. Don't put the concentric-circle graphic behind tables or charts, or show two at once.
- Don't use physical left/right utilities (`ml-`, `left-`, `text-left`); use `ms-`, `inset-s-`, `text-start`. The app is English only (ADR-0004) but stays RTL-safe.
- Danger buttons reuse the rejected tint with slate text, never coral text.

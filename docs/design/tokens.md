# Tokens: how to use them

> **Superseded in part (21 Dec 2026):** the current look is the quiet-gloss direction in `design-system.md`
> ("Current direction"). Where this file differs on radius, motion, glare, lift, canvas layers or type sizes, that section wins.

Source of the decisions: `docs/design/v2-direction.md` (UX v2 "Lightbox"). Brand rules: `docs/branding/brand-notes.md`.

## Files (`packages/ui/src`)
| File | Holds |
|---|---|
| `tokens.css` | brand palette, type scale, radius, shadows, nav widths, semantic surfaces (light + dark), Tailwind utilities, focus ring. Imports the two files below |
| `tokens-status.css` | the status palette v2: `--status-{a,b,c,d,e,ur,ns,tr}` with `-ink`, `-edge`, `-tint`, light and dark |
| `tokens-motion.css` | motion durations and easings, keyframes, `.ui-lift`, `.ui-hero-tile`, `.ui-rail-*`, reduced motion |
| `tokens.ts` | the same values for TypeScript: `colors`, `chartColors`, `fontSizes`, `radii`, `motion`, `statusPalette`, `statusCodes` |
| `status-map.ts` | THE status to colour map (`statusColor`, `statusKeyOf`, `statusColorOf`, bucket aliases) as CSS variables |

`tokens.contrast.test.ts` parses all three CSS files and fails when `tokens.ts` drifts or any text/background pair drops below AA.

## Use
- `apps/web/src/app/globals.css` imports `@innovo/ui/tokens.css` once. Tailwind generates utilities from it; the default palette, type scale, radii, shadows and weights are cleared, so off-brand classes do not compile.
- `@theme static` holds raw values (all emitted as CSS variables, so charts can use `var(--color-chart-teal)`).
- `:root` and `[data-theme='dark']` hold the semantic variables. Use the matching utilities (`bg-card`, `text-fg`, `border-hair`).
- Switch themes with `data-theme="dark"` on `<html>`. The app ships light.
- Focus ring: add `ui-focus` to custom interactive elements (2 px, `--focus`: slate on light, aqua on dark; always aqua inside `.ui-on-dark`).
- Add a token: edit `tokens*.css` and `tokens.ts`, keep values as 6 or 8 digit hex, add the pair to `tokens.contrast.test.ts`.
- No hard-coded colours or font sizes outside these files. In TSX use Tailwind classes or `var(--token)`.

## Surfaces and elevation
| Utility | Variable | Light | Dark |
|---|---|---|---|
| `bg-page` | `--bg-page` | `#F4F6F6` | `#122023` |
| `bg-card` | `--bg-card` | `#FFFFFF` | `#1B2D31` |
| `bg-overlay` | `--bg-overlay` (popover, drawer, tooltip) | `#FFFFFF` | `#22363B` |
| `bg-rail` | `--bg-rail` (side navigation) | `#122023` | `#0E1A1C` |
| `bg-hero` | `--bg-hero` (hero panel) | `#122023` | `#0E1A1C` |
| `bg-hero-tile` | `--bg-hero-tile` (glass plate) | `#1B2D31` | `#1B2D31` |
| `border-hair` | `--line-hair` | `#1220231A` | `#FFFFFF14` |
| `text-hero-fg`, `text-hero-muted` | on the slate surfaces, both themes | `#FFFFFF`, `#FFFFFFB8` | same |

Shadows (light only, dark gets depth from lighter surfaces): `shadow-ambient` (cards at rest), `shadow-raised` (clickable card hover, = `shadow-card-hover`), `shadow-overlay`. Alias `shadow-card` = ambient.

## Radius
`rounded-sm` 4 (tags) · `rounded-md` 8 (controls) · `rounded-lg` 12 (overlays) · `rounded-xl` 16 (cards, tiles) · `rounded-2xl` 24 (hero tray) · `rounded-full` (chips, badges).

## Type scale (Poppins 300 to 600, self-hosted)
`text-chip` 11/1 (letter chips, 600, tracking 0.02em) · `text-xs` 12/1.5 (axis ticks, chart labels) · `text-caption` 13/1.45 (card description, KPI secondary) · `text-sm` 14/1.5 (body, table, KPI label 500) · `text-base` 16 (card title 600) · `text-xl` 20 · `text-2xl` 24/1.2 (page title 600) · `text-kpi-sm` 28/1 (KPI figure under 400 px) · `text-3xl` 32 · `text-4xl` 40 (KPI figure, tracking -0.02em, `%` at 0.6em / 500 / 70 %).

## Status palette v2
One colour per letter, in KPI families. The same colour is used by charts, chips, badges, tiles and meters through `status-map.ts`.

| Code | Meaning | Light mark | Light ink | Light edge | Dark mark | Dark ink | Dark edge |
|---|---|---|---|---|---|---|---|
| A | Approved | `#2A9A82` | slate | mark | `#3AA78E` | slate | mark |
| B | Approved as noted | `#85E9B6` | slate | `#17895B` | `#93F7C3` | slate | mark |
| C | Revise and resubmit | `#CB4644` | white | mark | `#E8605B` | slate | mark |
| D | Rejected | `#8E0D39` | white | mark | `#AA2E4E` | white | `#E0607E` |
| E | For information / record | `#6E67BD` | white | mark | `#6E67BD` | white | `#9A95D6` |
| UR | Under review | `#005381` | white | mark | `#6FC1F6` | slate | mark |
| NS | Not submitted (planned) | `#C6A758` | slate | `#8A6E1F` | `#D3B465` | slate | mark |
| TR | Terminated | `#A2ACAB` | slate | `#6F8695` | `#6F8695` | (outline chip) | mark |

- **mark** fills a chart segment, chip or meter. **ink** is the letter on the mark (at least 4.5:1). **edge** is the ring for fills below 3:1 on the card (WCAG 1.4.11). **tint** (`--status-x-tint`) is the badge background: mark at 16 % (light) / 24 % (dark).
- Dark edges for D and E are additions to the direction doc (its dark marks are 2.19 and 2.96 against the card); both are checked at 3:1 in `tokens.contrast.test.ts`.
- TR is always an outline chip (grey mark cannot carry a 4.5:1 letter in dark).
- Buckets reuse letter colours: `A·B` = A, `C·D` = C, `UR`, `NS`, `E·TR` = E.
- `.ui-on-dark` re-scopes the dark values (and the aqua focus ring) onto anything that sits on slate in the light theme: hero panel, sidebar, navigation drawer.
- Old tone variables (`--status-approved`, `-rejected`, `-review`, `-nosub`, `-info`, `-terminated`) are now aliases of the edge/tint values above, so `Tag`, `Badge` fallbacks and `bg-approved-tint` keep working.
- Re-run the colour-blind check after any change (commands in `v2-direction.md` 3.2).

## Hero glass
`--highlight-top` (`#9EF3EE2E`, machined top edge), static sheen `linear-gradient(180deg, #FFFFFF0F, #FFFFFF00 45%)` (at most +6 % white where text sits: white text stays above 11:1, tested), pointer glare `radial-gradient(240px circle at var(--mx) var(--my), #9EF3EE1F, transparent 60%)` (hover, fine pointers). Classes: `.ui-hero-tile`, `.ui-hero-sweep`, `.ui-hero-glow`. Only on the hero panel, its tiles and the login panel.

## Navigation
`--nav-w-expanded` 248 px, `--nav-w-collapsed` 72 px. Utilities `bg-rail`, `text-hero-fg`, `border-hero-line`.

Full table of values and contrast results: `design-system.md` (v1 values) and this file (v2).

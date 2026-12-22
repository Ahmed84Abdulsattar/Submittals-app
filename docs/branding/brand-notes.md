# Innovo brand: notes for the web app
Extracted from `Innovo_Brand_Guidelines_1.9.pdf` (v1.9, Feb 2026). The full PDF is in this folder; use these notes first and only open the PDF to check a specific page.

## Logo (PDF p.17–23)
- Files in `logo/` are **cropped for web** (tight viewBox). `original-*.svg` are the untouched 1920×1080 artworks.
  - `innovo-slate.svg` → on white/light backgrounds (preferred)
  - `innovo-white.svg` → on slate/dark backgrounds (preferred)
  - `innovo-aqua.svg` → on slate only (never on white: contrast 1.27:1)
- Minimum size on screen: **80 px wide**.
- Clear space around the logo = height of the "i" (≈ 21% of logo height).
- Never distort, outline, recolour, change the font, put on busy backgrounds or low contrast.

## Colours (PDF p.25–26)
| Token | HEX | Role | Contrast on white | on slate |
|---|---|---|---|---|
| `slate` | `#122023` | **Primary.** Text, header/sidebar background, primary buttons | 16.7 ✅ | — |
| `aqua` | `#9EF3EE` | **Primary.** Accent on slate (active nav, highlights, focus ring on dark), tints on light | 1.27 ❌ text | 13.1 ✅ |
| `white` | `#FFFFFF` | **Primary.** Page/cards background | — | 16.7 ✅ |
| `grey` | `#A2ACAB` | Secondary, small amounts: borders, dividers, disabled | 2.3 (not for text) | 7.2 |
| `steel` | `#6F8695` | Secondary: secondary text on white only at ≥ 18px/bold (3.8:1), icons | 3.8 | 4.4 |
| `sky` | `#8BA8C8` | Secondary: chart fill, subtle backgrounds | 2.5 | 6.8 |

**Support colours: charts, graphs and infographics ONLY** (never backgrounds, headlines, large text or circle graphics):
`#FF6666` coral · `#157A6E` teal · `#91A6FF` periwinkle · `#208AAE` ocean · `#BAB1A0` sand · `#F5F2B8` cream

Rule from the guide: every screen must use slate, aqua and white as the main colours. Secondary colours only in small quantities.

### Web-specific decisions (derived; the guide doesn't cover them)
- **Body text:** slate on white. **Secondary text:** slate at 70% opacity (`#122023B3`), not grey, so it passes AA.
- **Aqua is never text on white.** On light surfaces use it as a background tint (e.g. selected row `#9EF3EE33`) with slate text, or as a thick underline/indicator.
- **Primary button:** slate background + white text; hover: slate + aqua text. **On dark:** aqua background + slate text.
- **Focus ring:** 2px slate on light surfaces, 2px aqua on slate surfaces.
- **App shell:** slate top bar/sidebar with the white logo and aqua active indicator; white content area; light surface `#F4F6F6` for page background (a neutral tint of grey).
- **Status colours** (charts, badges; badges use a tinted background + slate text + an icon, so colour is never the only signal):
  | Status | Meaning | Colour |
  |---|---|---|
  | **B** | Approved | teal `#157A6E` |
  | **C** | Revise & resubmit (counted as Rejected) | coral `#FF6666` |
  | **UR** | Under review | ocean `#208AAE` |
  | Shop Drawings vs Material (series) | — | slate `#122023` / sky `#8BA8C8` |
- **Dark mode:** slate background, white text, aqua accents (the guide's preferred "white logo on slate").

## Typography (PDF p.28–29)
- **Latin: Poppins**. Weights: Light 300, Regular 400, Medium 500, SemiBold 600. Don't use Bold 700+ (not in the guide).
- **Arabic: Noto Kufi Arabic** — not used: the web app is English only (ADR-0004).
- Fallback: **Calibri**, then system sans-serif.
- Poppins is an Open Font License font. **Self-host it** (`@fontsource/poppins`) so the app works on a server without internet. No Google Fonts CDN.
- Suggested scale (web): 12 / 14 (body) / 16 / 20 / 24 / 32 / 40 (KPI numbers), line-height 1.5 body, 1.2 headings. Headlines: SemiBold; body: Regular; labels: Medium.

## Graphics (PDF p.40–44)
- Signature graphic: **concentric circles** (10 circles), keyline (thin ~0.35pt-equivalent → 1px on screen) or solid.
- Allowed combinations: aqua on slate, slate on aqua, white on slate, slate on white (also as a faint watermark tint).
- Only **one** concentric-circle graphic visible at a time. Good uses: login screen background, empty states, the dashboard header. Never behind data tables or charts.

## Tone of voice (PDF "2_Tone of voice" section)
UK English spelling (Oxford dictionary), minimal punctuation, no Oxford comma. Plain, confident labels: "Approved", "Under review", "Revise and resubmit".

## Amendment (18 Nov 2026, product owner, D26) [superseded by the amendment of 21 Dec 2026 below]
The plain white content area / flat `#F4F6F6` page is replaced by the **v3 canvas** (docs/design/v2-direction.md §12): one
fixed background layer built **only from brand colours** (slate, aqua, sky, ocean, periwinkle; teal in dark), a soft top
light, a fine grain tile and the concentric-circle motif as a faint watermark. Content surfaces stay light (light theme) or
dark slate (dark theme) glass with AA contrast for all text; logo rules, colours and Poppins are unchanged. Reason: the
product owner asked for a glossy, non-plain background ("the background is so white plain, not glossy").

## Amendment (21 Dec 2026, product owner): "quiet gloss" replaces the v3 canvas
The owner kept a glossy, modern feel with less gloss. This replaces the **v3 canvas of 18 Nov** (the ocean / periwinkle /
teal mesh, top light, grain tile and circle watermark behind the content). Values are in `packages/ui/src/tokens.css`,
`glass.css` and `canvas.css`; the contrast tests (`tokens.contrast.test.ts`, `canvas.contrast.test.ts`) check them.
- **Page:** near-white `#F4F6F6` (`--bg-page`; dark `#061113`) with **one faint aqua light** at the top end of the canvas
  (`--aura-aqua`: aqua at 20 %, 8 % in dark). No other colour in the background; nothing in it moves.
- **Colours:** **slate is the primary** (`--primary` `#122023`, white text; hover: aqua text). In dark the primary is aqua
  with slate text. Slate and aqua are the only colours outside charts and status marks; the support colours stay chart
  only, as above.
- **Cards and the KPI strip are solid, never blurred:** white with a 1 % top-to-bottom sheen, a 1 px slate hairline and
  a soft two-layer neutral shadow (`--glass-card-*`, `--glass-filter-card: none`).
- **Glass (translucent fill + blur) only where content passes underneath:** overlays (menus, popovers, dialogs, drawers:
  `--glass-overlay`, 16 px blur) and the bars that stay while the page scrolls: the scope bar and a stuck filter bar
  (12 px), the sticky table header (8 px) and the phone top bar (16 px). Tooltips are solid. The side panel is solid
  slate with an aqua bar on the active entry.
- **Radius:** 4 / 8 / 12 / 16 px: `--radius-sm` 4 (tags), `--radius-md` / `--radius-control` / `--radius-tile` 8
  (buttons, fields, segmented controls, menu items, tiles), `--radius-lg` / `--radius-card` 12 (cards, tables, KPI
  strip), `--radius-xl` 16 (dialogs, drawers, popovers); `--radius-full` only for status letter chips, avatars and the
  count dot.
- **Type scale 12–40 px** (Poppins 300–600, as above): 12 (captions, chips, overlines), 14 (body in tables and forms),
  16 (body, titles, lead), 20, 24 (page titles), 32 (small KPI figures), 40 (KPI figures and the ledger).
- **Motion: nothing moves on page load**, with one exception the owner chose to keep (21 Dec 2026): the dashboard
  charts draw in (lines 900 ms, each marker when the line reaches it). The page entrance no longer animates. Changes
  after load (a filter, a hover, an update) still morph or dim briefly. With `prefers-reduced-motion` every animation
  shows its final state at once, the draw-in included.
  **Second exception (product owner, 22 Dec 2026): the dashboard hero.** The project photo banner is back at the top of
  the dashboards. On All projects it plays by itself, slowly: one project cross-fades into the next about every 8 s
  (900 ms fade, no zoom, no blur). It always has a visible pause / play button (WCAG 2.2.2) and waits while it is
  hovered, focused or touched. With `prefers-reduced-motion` it does not play at all and a slide chosen with the arrows
  or dots swaps without a fade. A project's own dashboard shows its one photo, still. The code and name sit on a slate
  plate (85 % slate, 8 px radius), so they pass AA on any photo (`project-photo.contrast.test.ts`).

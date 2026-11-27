# ADR-0004: The web UI is English only
- Status: Accepted
- Date: 2026-10-15
- Deciders: Product owner (decided 2026-10-15), architect
- Supersedes: the Arabic/RTL requirement formerly in CONTRIBUTING.md section 5 and the Arabic font (Noto Kufi Arabic) in
  docs/branding/brand-notes.md

## Context
The first plan (step F1) included an English/Arabic toggle with right-to-left layout and the Noto Kufi Arabic font.
The product owner decided on 2026-10-15 that the UI is English only (CONTRIBUTING.md section 5). The source Excel, the existing
HTML dashboard and the consultant correspondence are all in English.

## Options considered
1. **English + Arabic with an RTL toggle.** Wider audience, but every screen, chart and table must be designed, translated and
   tested twice (LTR and RTL), plus a second font family to ship.
2. **English only, strings kept in one dictionary.** No toggle, no RTL testing, one font. Wording is still reviewed in one file,
   and adding a language later is a contained change.
3. **English only, strings written inline in components.** Least code now, but wording is scattered and a later language means
   touching every component.

## Decision
Option 2.
- `<html lang="en">` is fixed. No language toggle, no `dir` switching, no Arabic font is bundled.
- UI strings live in `apps/web/src/shared/i18n/messages.ts` (UK English, brand tone of voice) and are read with `t(key)`.
  Feature-specific wording may live in the feature, but not inline in JSX.
- Logical CSS properties (`ms-`/`me-`/`ps-`/`pe-`/`start`/`end`) remain the preferred style; they cost nothing and keep RTL cheap
  if it is ever requested.
- Arabic text that appears in the data (e.g. a name in a description) is still displayed as entered.

## Consequences
+ Smaller scope for F3 and e2e: one layout direction, one screenshot set per width.
+ Smaller bundle: Poppins only.
− Adding Arabic later needs: a locale store and provider, a second dictionary, RTL review of every screen, and the
  Noto Kufi Arabic font. Write a new ADR superseding this one if that happens.

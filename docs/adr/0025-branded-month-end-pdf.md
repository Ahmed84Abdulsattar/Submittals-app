# ADR-0025: The month-end report as a branded PDF

Date: 2026-12-15 · Status: accepted

## Context
The month-end PDF was one column of plain Helvetica text: no logo, no charts, and letters outside Western Europe lost their
accents. docs/05 §10.8 asks for Innovo branding with bundled fonts and no CDN. The API runs in a small container that may have
no internet (ADR-0002), so a headless browser is not an option.

## Decision
1. `reporting` draws the report itself, behind a port: `MonthReportPdf` (application) → `BrandedMonthReportPdf`
   (`infrastructure/pdf`). Text, lines and charts are PDF vectors; there is no browser, no native library and no image.
2. **Font**: Poppins Regular and SemiBold from `@fontsource/poppins` (OFL-1.1, already used by the web app, now also a
   dependency of the API), embedded in the file with a character table, so the text can be searched and copied. Latin and
   Latin Extended are covered. Anything else, Arabic included, is written as "?": the app is English only (ADR-0004).
3. **Content**, in this order: the tiles (percent first), status shares, disciplines, the change since the closed month before
   (docs/05 §17), monthly progress, the 15 subcontractors with the most submittals, the written report and its issues. Every
   figure comes from the frozen snapshot; the PDF computes nothing. The comparison uses the version being exported and the
   newest version of the earlier month.
4. The Excel export gains a sheet "Change" with the same comparison.
5. ~~The demo (mock API) keeps a plain text PDF with the same figures.~~ (demo removed, ADR-0028)

## Consequences
- About 40 KB per report, made in milliseconds in the request.
- Colours of neighbouring bar parts were checked for colour-blind readers; large parts also print their share.
- A new section is a function in `sections.ts` or `charts.ts`. The PDF is not tagged for screen readers; the same figures are on
  the accessible Progress page.

## Amendment A1 (2026-12-17): one PDF per project
`GET /projects/{id}/snapshots/{month}/report.pdf` puts every closed log of the month in one file: each log starts on a page with its own
head, and the written report with its issues comes once, at the end. Logs are never added up (D40). The PDF per log stays.

# Source data (NOT committed to git)

`.gitignore` excludes `source-data/**/*.xlsx` and `source-data/**/*.html` — never commit these files.

| Folder | What | Use |
|---|---|---|
| `unified/` | `Innovo - Unified Shop Drawing Log.xlsx`, `Innovo - Unified Material Submittal Log.xlsx` (template v1, 17.10.2026) | The import format for all projects (docs/05, ADR-0007). The MS file's 51 sample rows are the acceptance test (`docs/data/fixtures/ms-sample-expected.json`). |
| `legacy/` | Old project logs (7 shop drawing + 8 material files: i120, i121, i125, i128, i129, i134, Watermaster) | Imported by the transitional legacy importer with a per-project mapping profile (ADR-0011, `docs/data/legacy-logs.md`). |
| (root) | `i128 - Engineering Log - Sep.xlsx` | History: the old i128 September log that the first importer was built for (docs/01). |

Test fixtures used by automated tests live under `packages/importer/test/fixtures/` (anonymised / synthetic).

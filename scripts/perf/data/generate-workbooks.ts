// Performance data set: unified SD, MS and As Built logs (template v1) for N synthetic projects, written as real .xlsx
// files so they are loaded through the production import path (analyse + commit), exactly as a migrator would load them.
//
//   node apps/api/node_modules/tsx/dist/cli.mjs scripts/perf/data/generate-workbooks.ts \
//     --out var/perf/workbooks/p40 --projects 40 [--seed 17] [--min-refs 300] [--max-refs 800] [--today 2026-11-25]
//
// Deterministic (seeded PRNG). Writes <out>/<code>-<log>.xlsx and <out>/manifest.json. Fictional names only.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildUnifiedWorkbook, TEMPLATE_SAMPLE_LISTS, type FixtureRow } from '../../../packages/importer/src/fixtures/index';
import { UNIFIED_AB_V1, UNIFIED_MS_V1, UNIFIED_SD_V1 } from '../../../packages/importer/src/unified/profiles';
import { prng } from '../lib/common.mjs';

type LogType = 'SD' | 'MS' | 'AB';
type Rng = ReturnType<typeof prng>;

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    projects: { type: 'string', default: '40' },
    seed: { type: 'string', default: '17' },
    'min-refs': { type: 'string', default: '300' },
    'max-refs': { type: 'string', default: '800' },
    today: { type: 'string', default: new Date().toISOString().slice(0, 10) },
  },
});
if (values.out === undefined) throw new Error('--out <dir> is required');
const OUT = resolve(values.out);
const PROJECTS = Number(values.projects);
const MIN_REFS = Number(values['min-refs']);
const MAX_REFS = Number(values['max-refs']);
const TODAY = Date.parse(`${values.today}T00:00:00Z`);
const DAY = 86_400_000;
const REVIEW_REV0 = 14;
const REVIEW_RESUB = 7;

const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const pad = (n: number, width: number): string => String(n).padStart(width, '0');

const A = ['Gulf', 'Desert', 'Falcon', 'Pearl', 'Oasis', 'Crescent', 'Horizon', 'Summit', 'Coastal', 'Atlas', 'Union', 'Prime', 'Metro', 'Vertex', 'Harbour'];
const B = ['Steel', 'Glass', 'Facades', 'Joinery', 'Interiors', 'Landscaping', 'Waterproofing', 'Concrete', 'Ceilings', 'Stone', 'Aluminium', 'Signage', 'Doors', 'Precast', 'Paints'];
const SUFFIX = ['LLC', 'L.L.C.', 'Contracting LLC', 'Trading LLC', 'Industries'];
const MAKERS = ['Nordwerk', 'Stellar Materials', 'Arcadia Coatings', 'Kestrel Systems', 'Brightline', 'Corvid Industrial', 'Tessera', 'Halvard'];

/** ~150 fictional subcontractors; 1 in 20 rows writes a spelling variant (upper case, no dots) to exercise the keys. */
const SUBCONTRACTORS = A.flatMap((a, i) => B.filter((_, j) => (i + j) % 3 !== 0).map((b, j) => `${a} ${b} ${SUFFIX[(i + j) % SUFFIX.length]}`)).slice(0, 150);
const variant = (name: string): string => name.toUpperCase().replace(/\./g, '').replace(/-/g, ' ');

const categories = TEMPLATE_SAMPLE_LISTS.categories;
const materialItems = TEMPLATE_SAMPLE_LISTS.materialItems;
const loc = TEMPLATE_SAMPLE_LISTS.locations;

interface Revision {
  rev: number;
  planned: number | null;
  submitted: number | null;
  returned: number | null;
  code: string | null;
  overdue: number | null;
}

const CODE_WEIGHTS = { A: 25, B: 35, C: 22, D: 8, E: 5, TR: 3 };
const NUMERIC: Readonly<Record<string, string>> = { A: '1', B: 'Code 2', C: '3', E: 'CODE 4' };

/** The revision chain of one Submittal Ref. No.: Rev 0, then a resubmission after every C / D, as on a real log. */
function revisions(rng: Rng, planned: number): Revision[] {
  const chain: Revision[] = [];
  let submitted = planned + rng.int(-5, 20) * DAY;
  for (let rev = 0; rev < 5; rev += 1) {
    const plannedDate = rev === 0 ? planned : null;
    if (submitted > TODAY || (rev === 0 && planned > TODAY - 3 * DAY && rng.chance(0.7))) {
      if (rev === 0) chain.push({ rev, planned: plannedDate, submitted: null, returned: null, code: null, overdue: null });
      return chain;
    }
    const reviewDays = rev === 0 ? REVIEW_REV0 : REVIEW_RESUB;
    const returned = submitted + rng.int(4, reviewDays + 12) * DAY;
    if (returned > TODAY) {
      const elapsed = Math.round((TODAY - submitted) / DAY);
      chain.push({ rev, planned: plannedDate, submitted, returned: null, code: null, overdue: Math.max(0, elapsed - reviewDays) || null });
      return chain;
    }
    let code = rng.weighted(CODE_WEIGHTS);
    if (rev >= 3 && (code === 'C' || code === 'D')) code = 'B';
    const written = rng.chance(0.05) && NUMERIC[code] !== undefined ? NUMERIC[code] : code;
    chain.push({ rev, planned: plannedDate, submitted, returned, code: written, overdue: null });
    if (code !== 'C' && code !== 'D') return chain;
    submitted = returned + rng.int(3, 20) * DAY;
  }
  return chain;
}

function location(rng: Rng): Record<string, string> {
  return { location1: rng.pick(loc.location1), location2: rng.pick(loc.location2), location3: rng.pick(loc.location3) };
}

function subcontractorOf(rng: Rng, pool: readonly string[]): string {
  const name = rng.pick(pool);
  return rng.chance(0.05) ? variant(name) : name;
}

function dateFields(r: Revision): Record<string, string | number | null> {
  return {
    rev: r.rev,
    plannedSubmissionDate: r.planned === null ? null : iso(r.planned),
    dateSubmitted: r.submitted === null ? null : iso(r.submitted),
    dateReturned: r.returned === null ? null : iso(r.returned),
    consultantCode: r.code,
    overdueDays: r.overdue,
  };
}

function shopDrawingRows(rng: Rng, code: string, log: LogType, refs: number, start: number, pool: readonly string[]): FixtureRow[] {
  const rows: FixtureRow[] = [];
  for (let n = 1; n <= refs; n += 1) {
    const category = rng.pick(categories);
    const ref = `${code}-${log}-${category.defaultDiscipline || 'GEN'}-${pad(n, 4)}`;
    const planned = start + rng.int(0, Math.round((TODAY + 60 * DAY - start) / DAY)) * DAY;
    const place = location(rng);
    const subcontractor = subcontractorOf(rng, pool);
    for (const r of revisions(rng, planned)) {
      rows.push({
        fields: {
          submittalRef: ref, category: category.name, ...place, ...dateFields(r),
          title: `${log === 'AB' ? 'As built' : 'Shop drawing'} ${category.name.slice(5)} ${place.location2} #${n}`,
          drawingNo: `${code}-DWG-${pad(n, 5)}`, drawingTitle: `${category.name.slice(5)} details sheet ${rng.int(1, 9)}`,
          sheetCount: rng.int(1, 40), subcontractor, subconTransmittalNo: `TR-${pad(rng.int(1, 9999), 4)}`,
          workflowRef: `WF-${code}-${pad(n, 5)}-${r.rev}`, clearCopy: r.code === 'A' || r.code === 'B' ? rng.pick(['Y', 'N']) : null,
          remarks: rng.chance(0.15) ? 'Comments to be incorporated in the next revision' : null,
        },
      });
    }
  }
  return rows;
}

function materialRows(rng: Rng, code: string, refs: number, start: number, pool: readonly string[]): FixtureRow[] {
  const rows: FixtureRow[] = [];
  for (let n = 1; n <= refs; n += 1) {
    const item = rng.pick(materialItems);
    const ref = `${code}-MS-${pad(n, 4)}`;
    const planned = start + rng.int(0, Math.round((TODAY + 60 * DAY - start) / DAY)) * DAY;
    const subcontractor = subcontractorOf(rng, pool);
    const manufacturer = rng.pick(MAKERS);
    for (const r of revisions(rng, planned)) {
      rows.push({
        fields: {
          submittalRef: ref, materialItem: item.name, ...dateFields(r),
          materialDescription: `${item.name} by ${manufacturer}, type ${rng.int(1, 12)}`, manufacturer, subcontractor,
          subconTransmittalNo: `TR-${pad(rng.int(1, 9999), 4)}`,
          dateReceivedFromSubcon: r.submitted === null ? null : iso(r.submitted - rng.int(1, 5) * DAY),
          workflowRef: `WF-${code}-M${pad(n, 5)}-${r.rev}`,
          consultantResponseRef: r.returned === null ? null : `CR-${pad(rng.int(1, 99999), 5)}`,
          sampleRequired: rng.pick(['Y', 'N']), remarks: rng.chance(0.1) ? 'Sample to be submitted' : null,
        },
      });
    }
  }
  return rows;
}

const PROFILES = { SD: UNIFIED_SD_V1, MS: UNIFIED_MS_V1, AB: UNIFIED_AB_V1 } as const;

function main(): void {
  mkdirSync(OUT, { recursive: true });
  const rng = prng(Number(values.seed));
  const manifest = [];
  let totalRows = 0;
  for (let p = 1; p <= PROJECTS; p += 1) {
    const code = `PF${pad(p, 3)}`;
    const name = `Perf Project ${pad(p, 3)}`;
    const start = Date.parse('2025-01-01T00:00:00Z') + rng.int(0, 540) * DAY;
    const pool = Array.from({ length: rng.int(10, 25) }, () => rng.pick(SUBCONTRACTORS));
    for (const log of ['SD', 'MS', 'AB'] as const) {
      const refs = rng.int(MIN_REFS, MAX_REFS);
      const rows = log === 'MS' ? materialRows(rng, code, refs, start, pool) : shopDrawingRows(rng, code, log, refs, start, pool);
      const bytes = buildUnifiedWorkbook({
        profile: PROFILES[log],
        header: {
          name, code, client: 'Perf Client', consultant: 'Perf Consultant', mainContractor: 'Perf Contractor',
          reviewDaysRev0: REVIEW_REV0, reviewDaysResubmission: REVIEW_RESUB,
        },
        rows,
      });
      const file = `${code}-${log}.xlsx`;
      writeFileSync(resolve(OUT, file), bytes);
      manifest.push({ file, projectCode: code, projectName: name, logType: log, refs, rows: rows.length, bytes: bytes.length });
      totalRows += rows.length;
    }
  }
  writeFileSync(resolve(OUT, 'manifest.json'), `${JSON.stringify({ today: values.today, seed: values.seed, totalRows, files: manifest }, null, 2)}\n`);
  console.log(`[perf:data] ${manifest.length} workbooks, ${totalRows} rows -> ${OUT}`);
}

main();

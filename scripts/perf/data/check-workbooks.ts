// Dry run of the generated data set through the importer (packages/importer, in process, no database): every workbook
// must import without rejection, skipped rows or rows held for review, so the volume tests load what they claim.
//
//   node apps/api/node_modules/tsx/dist/cli.mjs scripts/perf/data/check-workbooks.ts var/perf/workbooks/p40-s17 [--today 2026-11-25]
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { importUnified } from '../../../packages/importer/src/index';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { today: { type: 'string', default: new Date().toISOString().slice(0, 10) } } });
const dir = resolve(positionals[0] ?? 'var/perf/workbooks/p40-s17');
const manifest = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8')) as { files: { file: string; projectCode: string; logType: 'SD' | 'MS' | 'AB'; rows: number }[] };

const totals = { files: 0, rows: 0, imported: 0, skipped: 0, review: 0, rejected: 0, ms: 0, codes: {} as Record<string, number>, revisions: {} as Record<number, number>, warnings: {} as Record<string, number> };
for (const entry of manifest.files) {
  const started = performance.now();
  const result = importUnified(new Uint8Array(readFileSync(resolve(dir, entry.file))), {
    reportDate: values.today as `${number}-${number}-${number}`,
    expectedProjectCode: entry.projectCode,
    expectedLogType: entry.logType,
  });
  totals.ms += performance.now() - started;
  totals.files += 1;
  totals.rows += entry.rows;
  if (result.rejection !== null && result.rejection !== undefined) {
    totals.rejected += 1;
    console.error(`${entry.file}: rejected ${result.rejection.code} ${result.rejection.message}`);
    continue;
  }
  totals.imported += result.summary.rowsImported;
  totals.skipped += result.summary.rowsSkipped;
  totals.review += result.summary.rowsInReview;
  for (const record of result.records) {
    const code = record.data.consultantCode ?? (record.data.dateSubmitted ? 'UR' : 'NS');
    totals.codes[code] = (totals.codes[code] ?? 0) + 1;
    totals.revisions[record.data.rev] = (totals.revisions[record.data.rev] ?? 0) + 1;
  }
  for (const [code, n] of Object.entries(result.summary.warningsByCode)) totals.warnings[code] = (totals.warnings[code] ?? 0) + n;
}
console.log(JSON.stringify({ ...totals, ms: Math.round(totals.ms), msPerFile: Math.round(totals.ms / totals.files) }, null, 2));
process.exitCode = totals.rejected + totals.skipped + totals.review === 0 ? 0 : 1;

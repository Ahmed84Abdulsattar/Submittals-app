/**
 * Prints, per legacy profile, the header row (column letter -> header text) and the first data rows, straight from the cells.
 * Used to author and check docs/data/legacy-import-mapping.md section 8. Read-only; source-data/legacy is gitignored.
 *
 *   node packages/importer/scripts/legacy-headers.mjs [profile-id ...]
 */
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';

const ROOT = new URL('../../../source-data/legacy/', import.meta.url);

/** [id, relative file, sheet, header row (1-based)] */
const FILES = [
  ['legacy-i120-sd-v1', 'shop-drawings/P-i120 CIVIL TRANSMITTAL LOG - LATEST  - SD.xlsx', 'SDS', 15],
  ['legacy-i121-sd-v1', 'shop-drawings/121-Log - Shop Drawings - Architectural (1).xlsx', 'SD-AR-ID', 13],
  ['legacy-i125-sd-p08p09-v1', 'shop-drawings/i125 - SD Logs-Structural-P08&P09 (Civil).xlsx', 'Shop Drawing (SD)', 13],
  ['legacy-i125-sd-watermaster-v1', 'shop-drawings/i125 - Technical Submittal Logs (Watermaster)  (Civil).xlsx', 'Shop Drawing (SD)', 13],
  ['legacy-i128-sd-v1', 'shop-drawings/i128 - Civil Master Log - (Shop Drawings).xlsx', 'Shop Drawing (SD)', 13],
  ['legacy-i129-sd-v1', 'shop-drawings/P-i129 Technical Submittal Logs-Civil-Architecture- - SD.xlsx', 'SDS', 16],
  ['legacy-i134-sd-v1', 'shop-drawings/i134 - Technical Log.xlsx', 'SDS', 18],
  ['legacy-i120-ms-v1', 'materials/P-i120 CIVIL TRANSMITTAL LOG - LATEST .xlsx', 'MS', 16],
  ['legacy-i121-ms-wp5-v1', 'materials/i121-Log - Material Submittal Log.xlsx', 'MAT-WP5-SE-AR-ID-VH', 10],
  ['legacy-i121-ms-wp6-v1', 'materials/i121-Log - Material Submittal Log.xlsx', 'MAT-WP6-LA', 10],
  ['legacy-i125-ms-p08p09-v1', 'materials/i125 - Material Submittal Logs-P08&P09 (Civil).xlsx', 'Material Submittal (MAR)', 13],
  ['legacy-i125-ms-p13-v1', 'materials/i125 - Material Submittal Logs-P13 (Civil).xlsx', 'Material Submittal (MAR)', 13],
  ['legacy-i125-ms-watermaster-v1', 'materials/i125 - Technical Submittal Logs (Watermaster)  (Civil).xlsx', 'Material Submittal (MAR)', 13],
  ['legacy-i128-ms-v1', 'materials/i128 - Civil Master Log - (Material Submittal, Sample).xlsx', 'Material Submittals Log', 13],
  ['legacy-i129-ms-v1', 'materials/P-i129 Technical Submittal Logs-Civil-Architecture-.xlsx', 'MT', 16],
  ['legacy-i134-ms-v1', 'materials/i134 - Technical Log - MT.xlsx', 'MS', 17],
];

const wanted = process.argv.slice(2);
for (const [id, file, sheet, headerRow] of FILES) {
  if (wanted.length > 0 && !wanted.includes(id)) continue;
  const wb = XLSX.read(readFileSync(new URL(file, ROOT)), { type: 'buffer', cellDates: false, sheets: [sheet] });
  const ws = wb.Sheets[sheet];
  if (!ws) {
    console.log(`== ${id}: sheet "${sheet}" not found (${wb.SheetNames.join(' | ')})`);
    continue;
  }
  const range = XLSX.utils.decode_range(ws['!ref']);
  console.log(`== ${id}  rows ${range.e.r + 1}  cols ${range.e.c + 1}`);
  const show = (r) => {
    const out = [];
    for (let c = 0; c <= Math.min(range.e.c, 30); c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && cell.v !== undefined && String(cell.v).trim() !== '') out.push(`${XLSX.utils.encode_col(c)}=${JSON.stringify(String(cell.v).slice(0, 40))}`);
    }
    return out.join(' ');
  };
  console.log(`  H${headerRow}: ${show(headerRow - 1)}`);
  for (let r = headerRow; r < headerRow + 2; r++) console.log(`  R${r + 1}: ${show(r)}`);
}

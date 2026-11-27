import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Legacy log per profile id, relative to source-data/legacy/ (gitignored; the local acceptance test skips absent files). */
export const LEGACY_FILES: Readonly<Record<string, string>> = {
  'legacy-i120-sd-v1': 'shop-drawings/P-i120 CIVIL TRANSMITTAL LOG - LATEST  - SD.xlsx',
  'legacy-i121-sd-v1': 'shop-drawings/121-Log - Shop Drawings - Architectural (1).xlsx',
  'legacy-i125-sd-p08p09-v1': 'shop-drawings/i125 - SD Logs-Structural-P08&P09 (Civil).xlsx',
  'legacy-i125-sd-watermaster-v1': 'shop-drawings/i125 - Technical Submittal Logs (Watermaster)  (Civil).xlsx',
  'legacy-i128-sd-v1': 'shop-drawings/i128 - Civil Master Log - (Shop Drawings).xlsx',
  'legacy-i129-sd-v1': 'shop-drawings/P-i129 Technical Submittal Logs-Civil-Architecture- - SD.xlsx',
  'legacy-i134-sd-v1': 'shop-drawings/i134 - Technical Log.xlsx',
  'legacy-i120-ms-v1': 'materials/P-i120 CIVIL TRANSMITTAL LOG - LATEST .xlsx',
  'legacy-i121-ms-wp5-v1': 'materials/i121-Log - Material Submittal Log.xlsx',
  'legacy-i121-ms-wp6-v1': 'materials/i121-Log - Material Submittal Log.xlsx',
  'legacy-i125-ms-p08p09-v1': 'materials/i125 - Material Submittal Logs-P08&P09 (Civil).xlsx',
  'legacy-i125-ms-p13-v1': 'materials/i125 - Material Submittal Logs-P13 (Civil).xlsx',
  'legacy-i125-ms-watermaster-v1': 'materials/i125 - Technical Submittal Logs (Watermaster)  (Civil).xlsx',
  'legacy-i128-ms-v1': 'materials/i128 - Civil Master Log - (Material Submittal, Sample).xlsx',
  'legacy-i129-ms-v1': 'materials/P-i129 Technical Submittal Logs-Civil-Architecture-.xlsx',
  'legacy-i134-ms-v1': 'materials/i134 - Technical Log - MT.xlsx',
};

export function legacyPath(profileId: string): string {
  return fileURLToPath(new URL(`../../../../source-data/legacy/${LEGACY_FILES[profileId] ?? ''}`, import.meta.url));
}

export const legacyFileExists = (profileId: string): boolean => existsSync(legacyPath(profileId));

export const readLegacyFile = (profileId: string): Uint8Array => new Uint8Array(readFileSync(legacyPath(profileId)));

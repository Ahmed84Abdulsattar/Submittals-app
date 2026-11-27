import type { LegacyProfile } from './legacy-types';
import { LEGACY_MS_PROFILES } from './profiles-ms';
import { LEGACY_SD_PROFILES } from './profiles-sd';

/** The 16 legacy profiles (docs/data/legacy-import-mapping.md section 2). Delete this folder to retire the legacy importer. */
export const LEGACY_PROFILES: readonly LegacyProfile[] = [...LEGACY_SD_PROFILES, ...LEGACY_MS_PROFILES];

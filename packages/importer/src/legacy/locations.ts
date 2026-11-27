import type { LegacyField, LegacyProfile } from './legacy-types';
import { beforeDot, firstBlock, levelCode } from './normalise';

export interface Locations {
  readonly location1: string | null;
  readonly location2: string | null;
  readonly location3: string | null;
}

/** One source value, cut as the profile says (area prefix, first block of a list, level code). */
function part(profile: LegacyProfile, field: LegacyField, value: string): string {
  const cut = profile.locations.cuts?.[field];
  if (cut === 'beforeDot') return beforeDot(value);
  if (cut === 'firstBlock') return firstBlock(value);
  return field === 'level' ? levelCode(value) : value;
}

function line(profile: LegacyProfile, fields: readonly LegacyField[] | undefined, read: (f: LegacyField) => string | null): string | null {
  const parts: string[] = [];
  for (const field of fields ?? []) {
    const value = read(field);
    if (value !== null) parts.push(part(profile, field, value));
  }
  return parts.length > 0 ? parts.join(' / ') : null;
}

/** The three location lines of a row (Level is merged into line 3 as "Zone / Level"). */
export function buildLocations(profile: LegacyProfile, read: (field: LegacyField) => string | null): Locations {
  const { location1, location2, location3 } = profile.locations;
  return {
    location1: line(profile, location1, read),
    location2: line(profile, location2, read),
    location3: line(profile, location3, read),
  };
}

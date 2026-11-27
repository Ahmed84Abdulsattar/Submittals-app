import type { CategoryDefinition, DisciplineDefinition, LocationLists, MaterialItemDefinition } from '@innovo/domain';

/** Reference lists of the unified templates (the `Lists` sheet), read from the workbook or built in. */
export interface StatusEntry {
  readonly code: string;
  readonly description: string;
  readonly nextAction: string;
}

export interface ReferenceLists {
  readonly categories: readonly CategoryDefinition[];
  readonly materialItems: readonly MaterialItemDefinition[];
  readonly disciplines: readonly DisciplineDefinition[];
  readonly locations: LocationLists;
  readonly statuses: readonly StatusEntry[];
  readonly latestSuperseded: readonly string[];
  readonly yesNo: readonly string[];
  readonly sustainability: readonly string[];
  readonly levelCodes: readonly string[];
}

type Tuples = readonly (readonly string[])[];

/** Compact form of the built-in lists (one tuple per line keeps the generated file small). */
export interface BuiltinListsTuples {
  readonly categories: Tuples;
  readonly statuses: Tuples;
  readonly disciplines: Tuples;
  readonly materialItems: Tuples;
  readonly latestSuperseded: readonly string[];
  readonly yesNo: readonly string[];
  readonly sustainability: readonly string[];
  readonly location1: readonly string[];
  readonly location2: readonly string[];
  readonly location3: readonly string[];
  readonly levelCodes: readonly string[];
}

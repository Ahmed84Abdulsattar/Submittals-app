import {
  usesShopDrawingTemplate,
  type ConsultantCode,
  type KpiCategory,
  type LogType,
  type Status,
} from './codes';
import { UnknownStatusCodeError } from './errors';

/**
 * Project settings v2 (unified templates, docs/05 §3–5, ADR-0005 A5–A7). Everything project-specific the rules need is
 * data, never a constant or a branch on the project code (CONTRIBUTING.md 4.7). Code lists come from the file's `Lists`
 * sheet, seeded from `docs/data/reference/*-lists.csv`.
 */
export interface ProjectSettings {
  /** Review days for Rev 0 / blank Rev. (cell I4). */
  readonly reviewDaysRev0: number;
  /** Review days for a resubmission, Rev. >= 1 (cell I5). */
  readonly reviewDaysResubmission: number;
  /** Upper bound for the rejection rate, as a fraction (0.10 = 10 %, default); met when strictly below (D3). */
  readonly rejectionTarget: number;
  /** All 8 statuses (A B C D E TR UR NS) with their KPI bucket, in display order. */
  readonly statusCodes: readonly StatusCodeDefinition[];
  /** The canonical disciplines with their variants, in display order: unified v1 has 9, OT the fallback (D48). */
  readonly disciplines: readonly DisciplineDefinition[];
  /** The 46 categories with their group and default discipline, in display order. */
  readonly categories: readonly CategoryDefinition[];
  /** The 191 material items (MS) and the category each belongs to. */
  readonly materialItems: readonly MaterialItemDefinition[];
  /** Location values of the SD Lists sheet (3 lines). Empty lists = no check. */
  readonly locations: LocationLists;
  /** Names an admin merged by hand, the same list for every project (ADR-0015 A2). Absent = none. */
  readonly subcontractorAliases?: readonly SubcontractorAlias[];
}

/** One merged name: rows written `fromKey` count as `toKey`, shown as `toName`. The Excel value never changes. */
export interface SubcontractorAlias {
  /** `subcontractorKey` of the name that was merged. */
  readonly fromKey: string;
  /** `subcontractorKey` of `toName`. */
  readonly toKey: string;
  readonly toName: string;
}

/** One status of the Lists sheet, e.g. { code: 'B', description: 'Approved as Noted', category: 'APPROVED' }. */
export interface StatusCodeDefinition {
  readonly code: Status;
  readonly description: string;
  readonly nextAction: string | null;
  readonly category: KpiCategory;
  /** Shown in the status distribution chart (unified v1: every code — docs/05 §5). */
  readonly inDistribution: boolean;
}

/** A canonical discipline of the template's reference set (D48, ADR-0017). */
export interface DisciplineDefinition {
  /** Canonical code, e.g. "STU". */
  readonly code: string;
  /** e.g. "Structural". */
  readonly name: string;
  /** Other codes files use for it, e.g. ["STR", "ST"]; matched case-insensitively after trim. */
  readonly variants?: readonly string[];
  /** The catch-all discipline a blank or unknown code counts as (OT); at most one per set. */
  readonly fallback?: boolean;
}

/** A category row of Lists (columns A–E), e.g. "1.04 Concrete Works" in group "1. Structure" (S), discipline STR. */
export interface CategoryDefinition {
  readonly name: string;
  readonly group: string;
  readonly groupCode: string;
  /** Discipline code; editable per project (Lists column E). */
  readonly defaultDiscipline: string;
}

/** A material item row of Lists (columns F–H, MS only). `category` is a `CategoryDefinition.name`. */
export interface MaterialItemDefinition {
  readonly name: string;
  readonly category: string;
}

/** Location lists (SD only): Phase / Package / Cluster, Building / Block, Zone / Part / Level. */
export interface LocationLists {
  readonly location1: readonly string[];
  readonly location2: readonly string[];
  readonly location3: readonly string[];
}

/** A project from an unknown Project Code starts PENDING (admins only, out of the portfolio) until approved (D7). */
export type ProjectStatus = 'PENDING' | 'ACTIVE' | 'ARCHIVED';

export interface Project {
  readonly id: string;
  /** Project Code from cell C4, e.g. "i128". Identifies the project; never the file name. */
  readonly code: string;
  /** C3. */
  readonly name: string;
  /** C5. */
  readonly client: string | null;
  /** C6. */
  readonly consultant: string | null;
  /** I3. */
  readonly mainContractor: string | null;
  readonly status: ProjectStatus;
  readonly settings: ProjectSettings;
}

/** Status mapping of a consultant code / status, per the project's settings. @throws UnknownStatusCodeError */
export function statusDefinition(status: Status, settings: ProjectSettings): StatusCodeDefinition {
  const found = settings.statusCodes.find((s) => s.code === status);
  if (!found) throw new UnknownStatusCodeError(status);
  return found;
}

/** KPI bucket of a status (A+B approved, C+D rejected, ... as configured). */
export function categoryOf(status: Status, settings: ProjectSettings): KpiCategory {
  return statusDefinition(status, settings).category;
}

/** Statuses of one KPI bucket, in settings order (e.g. APPROVED -> ['A', 'B']). */
export function statusesIn(category: KpiCategory, settings: ProjectSettings): Status[] {
  return settings.statusCodes.filter((s) => s.category === category).map((s) => s.code);
}

/** Codes that are consultant codes (not the calculated UR / NS). */
export function isConsultantCode(status: Status): status is ConsultantCode {
  return status !== 'UR' && status !== 'NS';
}

/** Location lines apply to the Shop Drawing template only (SD, AB); the MS log has no location columns. */
export function hasLocations(logType: LogType): boolean {
  return usesShopDrawingTemplate(logType);
}

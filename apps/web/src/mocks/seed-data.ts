import type { Issue, LogType } from '@innovo/contracts';
import { UNIFIED_AB_V1, UNIFIED_MS_V1, UNIFIED_SD_V1 } from '@innovo/importer';
import {
  SAMPLE_DASHBOARDS,
  SD_SYNTHETIC_CUSTOM_HEADER,
  abSyntheticRows,
  buildUnifiedWorkbook,
  msSampleRows,
  sdSyntheticRows,
  type FixtureRow,
} from '@innovo/importer/fixtures';
import { DEMO_DISCIPLINE_SPELLINGS, listsWithSpellings } from './seed-disciplines';
import { withDemoSubcontractors } from './seed-subcontractors';

/** Demo projects of the mock API: built in memory from the importer's fixtures, then loaded through the real sync path. */

export interface DemoProject {
  readonly code: string;
  readonly name: string;
  readonly client: string;
  readonly consultant: string;
  readonly reviewDays: { readonly rev0: number; readonly resubmission: number };
  readonly logs: readonly LogType[];
  /** Users assigned when the project is approved; empty = the project stays PENDING (waits for an admin). */
  readonly members: readonly string[];
  /** How many Material rows of the sample the project gets (all when omitted). */
  readonly msRows?: number;
  /** How many As Built rows of the synthetic log the project gets (all when omitted). */
  readonly abRows?: number;
  /** Which spelling of the subcontractor names the project's logs use (D42: same firms, written differently). */
  readonly spelling: 0 | 1;
  /** Seed of the generated placeholder photo (D43); absent = the project has no photo (brand-ring tile). */
  readonly photo?: number;
  /** D48: the project's Lists spell some Default Discipline codes their own way (variants, one unknown). */
  readonly disciplineSpellings?: Readonly<Record<string, string>>;
}

const TEAM = ['u-tm', 'u-eng', 'u-viewer'] as const;

export const DEMO_PROJECTS: readonly DemoProject[] = [
  {
    code: 'i128',
    name: 'Tower Residences',
    client: 'Meridian Developments',
    consultant: 'Atlas Consultants',
    reviewDays: { rev0: 14, resubmission: 14 },
    logs: ['SD', 'MS', 'AB'],
    members: TEAM,
    spelling: 0,
    photo: 0,
  },
  {
    code: 'i125',
    name: 'Marina Heights',
    client: 'Bluewater Holdings',
    consultant: 'Nile Engineering',
    reviewDays: { rev0: 14, resubmission: 7 },
    logs: ['SD', 'AB'],
    members: TEAM,
    abRows: 11,
    spelling: 1,
    photo: 1,
    disciplineSpellings: DEMO_DISCIPLINE_SPELLINGS,
  },
  {
    code: 'i121',
    name: 'Palm Court',
    client: 'Palm Estates',
    consultant: 'Atlas Consultants',
    reviewDays: { rev0: 14, resubmission: 14 },
    logs: ['MS'],
    members: TEAM,
    msRows: 30,
    spelling: 1,
  },
  {
    // An unknown Project Code: created PENDING by the sync, waiting for an admin to approve it and assign users.
    code: 'i150',
    name: 'Harbour Gate',
    client: 'Gate Developments',
    consultant: 'Atlas Consultants',
    reviewDays: { rev0: 14, resubmission: 14 },
    logs: ['MS'],
    members: [],
    msRows: 12,
    spelling: 0,
    photo: 2,
  },
];

function fixtureRows(project: DemoProject, logType: LogType): FixtureRow[] {
  if (logType === 'SD') return sdSyntheticRows();
  if (logType === 'AB') return abSyntheticRows(project.code).slice(0, project.abRows);
  return msSampleRows().slice(0, project.msRows);
}

/** The fixture rows of one demo log, with the project's spelling of the subcontractor names. */
export function rowsFor(project: DemoProject, logType: LogType): FixtureRow[] {
  return withDemoSubcontractors(fixtureRows(project, logType), logType, project.spelling);
}

const PROFILES = { SD: UNIFIED_SD_V1, MS: UNIFIED_MS_V1, AB: UNIFIED_AB_V1 } as const;
const FILE_TITLES: Readonly<Record<LogType, string>> = {
  SD: 'Shop Drawing',
  MS: 'Material Submittal',
  AB: 'As Built',
};

/** The totals on the Dashboard sheet are known for a complete sample log only; a cut or edited one has no such sheet. */
function dashboardOf(project: DemoProject, logType: LogType) {
  const cut = { SD: undefined, MS: project.msRows, AB: project.abRows }[logType];
  return cut === undefined ? { dashboard: SAMPLE_DASHBOARDS[logType] } : {};
}

/** The project's log as an .xlsx; `edit` lets the seed and the tests change rows (a later Excel version). */
export function demoWorkbook(
  project: DemoProject,
  logType: LogType,
  edit?: (rows: FixtureRow[]) => FixtureRow[],
): Uint8Array {
  const rows = rowsFor(project, logType);
  return buildUnifiedWorkbook({
    profile: PROFILES[logType],
    header: {
      name: project.name,
      code: project.code,
      client: project.client,
      consultant: project.consultant,
      mainContractor: 'Innovo Build LLC',
      reviewDaysRev0: project.reviewDays.rev0,
      reviewDaysResubmission: project.reviewDays.resubmission,
    },
    rows: edit === undefined ? rows : edit(rows),
    ...(edit === undefined ? dashboardOf(project, logType) : {}),
    ...(logType === 'SD' ? { customHeaders: [SD_SYNTHETIC_CUSTOM_HEADER] } : {}),
    ...(project.disciplineSpellings === undefined
      ? {}
      : { lists: listsWithSpellings(project.disciplineSpellings) }),
  });
}

export const demoFileName = (project: DemoProject, logType: LogType): string =>
  `${project.code} - ${FILE_TITLES[logType]} Log.xlsx`;

const NO_FIELDS = {
  issuedAt: null,
  actionBy: null,
  targetDate: null,
  suggestion: null,
  letterReference: null,
  eiNo: null,
  risk: null,
  affectedActivities: null,
  originator: null,
  projectIds: [] as string[],
  submittals: [] as Issue['submittals'],
  category: null,
  resolution: null,
  actionsTaken: null,
  closedAt: null,
} as const;

/** Area of Concern and Impact Log items of the first demo project (managed in the app, Q10); seed.ts names the project. */
export const DEMO_ISSUES: readonly Omit<Issue, 'id'>[] = [
  {
    ...NO_FIELDS,
    type: 'CONCERN',
    title: 'Facade bracket design not yet released',
    buildingCodes: ['Tower A'],
    status: 'OPEN',
    actionBy: 'Facade Engineer',
    targetDate: '2026-12-15',
    suggestion: 'Release the bracket calculations with Rev 1.',
    createdAt: '2026-11-04T07:30:00.000Z',
  },
  {
    ...NO_FIELDS,
    type: 'CONCERN',
    title: 'Long-lead lift components',
    buildingCodes: ['Tower B'],
    status: 'REOPENED',
    actionBy: 'Procurement',
    targetDate: '2027-01-31',
    suggestion: 'Confirm the factory slot in writing.',
    actionsTaken: 'Factory slot requested from the supplier; follow-up meeting held on 20 Nov.',
    createdAt: '2026-10-12T09:00:00.000Z',
  },
  {
    ...NO_FIELDS,
    type: 'IMPACT',
    title: 'Late approval of podium waterproofing',
    buildingCodes: ['Podium'],
    status: 'OPEN',
    issuedAt: '2026-09-10',
    letterReference: 'INN-LTR-0412',
    risk: 'High',
    affectedActivities: 'Podium slab pour',
    originator: 'Main contractor',
    category: 'Late approval',
    createdAt: '2026-09-10T10:00:00.000Z',
  },
  {
    ...NO_FIELDS,
    type: 'IMPACT',
    title: 'Revised MEP coordination drawings',
    buildingCodes: ['Tower A'],
    status: 'CLOSED',
    issuedAt: '2026-06-02',
    eiNo: 'EI-0178',
    risk: 'Medium',
    affectedActivities: 'Ceiling works',
    originator: 'Consultant',
    category: 'Design change',
    resolution: 'Coordination drawings re-issued as Rev C and approved by the consultant.',
    actionsTaken: 'Clash workshop with MEP and structure; ceiling setting-out revised.',
    createdAt: '2026-06-02T08:00:00.000Z',
    closedAt: '2026-11-18T12:00:00.000Z',
  },
];

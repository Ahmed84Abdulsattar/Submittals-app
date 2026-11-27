import type { LegacyField } from '../legacy-types';
import { LEGACY_PROFILES } from '../profiles';
import { normaliseHeader } from '../../unified/match-headers';

/**
 * Header texts the old logs use for each canonical legacy field (docs/data/legacy-logs.md). The synonyms of the required
 * fields are the union of the header texts of the six project profiles (i120 i121 i125 i128 i129 i134); the rest come from
 * the same logs' optional columns. Compared after `normaliseHeader`. This is data: a new spelling is one more entry.
 */
const BASE: Readonly<Partial<Record<LegacyField, readonly string[]>>> = {
  submittalRef: [
    'submittal ref no', 'submittal reference no', 'submittal referance no', 'sd submittal reference no', 'sd submittal referance no',
    'material submittal reference no', 'material submittal referance no', 'material submittal ref no', 'submittal ref', 'submittal no',
    'submittal number', 'ref no', 'reference no', 'sd ref no', 'mar ref no', 'transmittal no', 'cover sheet transmital no',
    'cover sheet transmittal no', 'submittal reference',
  ],
  rev: ['rev', 'revision', 'rev no', 'revision no', 'rev number', 'revision number', 'revision no'],
  state: ['state', 'revision state', 'latest superseded', 'l/s', 'latest/superseded', 'rev state'],
  subcontractor: ['subcontractor', 'sub contractor', 'sub-contractor', 'subcon', 'supplier', 'vendor', 'contractor'],
  subconTransmittalNo: ['subcon transmittal no', 'subcontractor transmittal no', 'subcon trans no', 'subcon ref no', 'subcontractor ref no'],
  workflowRef: ['workflow ref', 'workflow ref no', 'aconex ref', 'aconex workflow ref', 'aconex/workflow ref', 'aconex no', 'workflow no'],
  category: ['category', 'submittal category', 'package category', 'sd category'],
  discipline: ['discipline', 'disc'],
  title: ['title', 'submittal title', 'submittal description', 'sd title', 'subject', 'description of submittal'],
  drawingNo: ['drawing no', 'drawing number', 'dwg no', 'dwg number', 'drawing ref', 'drawing ref no'],
  drawingTitle: ['drawing title', 'dwg title', 'drawing description', 'drawing name'],
  sheetCount: ['no of sheets', 'number of sheets', 'sheets', 'sheet count', 'no of sheet'],
  dateSubmitted: ['date submitted', 'submitted date', 'submission date', 'date of submission', 'date sent', 'submitted on', 'date submit'],
  dateReturned: ['date returned', 'returned date', 'return date', 'reply date', 'date of reply', 'date replied', 'response date', 'date received from consultant'],
  status: ['status', 'consultant status', 'consultant code', 'code', 'review status', 'return status', 'reply status', 'consultant reply', 'response'],
  remarks: ['remarks', 'remark', 'comments', 'comment', 'notes'],
  folderLink: ['folder link', 'link', 'folder', 'hyperlink', 'file link'],
  clearCopy: ['clear copy', 'clear copy submitted'],
  bbs: ['bbs', 'bar bending schedule'],
  manufacturer: ['manufacturer', 'manufacturer/supplier', 'brand', 'make', 'manufacturer name'],
  materialDescription: ['material description', 'material item', 'materials', 'material name', 'item description', 'description of material'],
  sampleRequired: ['sample required', 'samples required', 'sample', 'samples', 'sample req'],
  sampleRef: ['sample ref', 'sample reference', 'sample ref no'],
  dateReceivedFromSubcon: ['date received from subcon', 'received from subcon', 'date received from subcontractor'],
  consultantResponseRef: ['consultant response ref', 'consultant ref', 'response ref', 'consultant reply ref', 'consultant response'],
  sustainabilityReview: ['sustainability review', 'sustainability'],
  transmittalToSubcon: ['transmittal to subcon', 'transmittal to subcontractor', 'return transmittal'],
  zone: ['zone'],
  level: ['level', 'floor'],
  area: ['area'],
  package: ['package'],
  building: ['building'],
  mansionNo: ['mansion no', 'mansion'],
  typeCode: ['type', 'type code'],
};

/** A header that means "description": it is the SD title or the material description, decided by the log type. */
export const DESCRIPTION_HEADERS: readonly string[] = ['description', 'item'];

/** Normalised synonym to field. A synonym claimed twice keeps its first field (the table above is ordered by priority). */
function build(): ReadonlyMap<string, LegacyField> {
  const table = new Map<string, LegacyField>();
  for (const [field, synonyms] of Object.entries(BASE) as [LegacyField, readonly string[]][]) {
    for (const text of synonyms) {
      const key = normaliseHeader(text);
      if (!table.has(key)) table.set(key, field);
    }
  }
  for (const profile of LEGACY_PROFILES) {
    for (const [field, text] of Object.entries(profile.headers) as [LegacyField, string][]) {
      const key = normaliseHeader(text);
      if (!table.has(key)) table.set(key, field);
    }
  }
  return table;
}

export const LEGACY_SYNONYMS: ReadonlyMap<string, LegacyField> = build();

/** Fields that identify a Shop Drawing log / a Material log. */
export const SD_SIGNALS: readonly LegacyField[] = ['drawingNo', 'drawingTitle', 'sheetCount', 'bbs', 'clearCopy'];
export const MS_SIGNALS: readonly LegacyField[] = ['materialDescription', 'manufacturer', 'sampleRequired', 'sampleRef', 'sustainabilityReview', 'transmittalToSubcon', 'consultantResponseRef'];

/** Always needed, whatever the log. */
export const CORE_REQUIRED: readonly LegacyField[] = ['submittalRef', 'rev', 'status', 'dateSubmitted'];

/** One of these must be mapped as well: what the submittal is about (Category / Material item, or the title for drawings). */
export const DESCRIPTOR_ANY_OF: Readonly<Record<'SD' | 'MS', readonly LegacyField[]>> = {
  SD: ['category', 'title', 'drawingNo'],
  MS: ['materialDescription', 'category'],
};

export const FIELD_LABELS: Readonly<Record<string, string>> = {
  submittalRef: 'Submittal Ref. No.', rev: 'Rev.', status: 'Consultant status / code', dateSubmitted: 'Date Submitted',
  dateReturned: 'Date Returned', category: 'Category', materialDescription: 'Material item / description', title: 'Title',
  drawingNo: 'Drawing No.', drawingTitle: 'Drawing title', subcontractor: 'Subcontractor', state: 'Revision state',
  subconTransmittalNo: 'Subcon transmittal no.', workflowRef: 'Workflow ref.', discipline: 'Discipline', sheetCount: 'Sheets',
  remarks: 'Remarks', folderLink: 'Folder link', clearCopy: 'Clear copy', bbs: 'BBS', manufacturer: 'Manufacturer',
  sampleRequired: 'Sample required', sampleRef: 'Sample ref.', dateReceivedFromSubcon: 'Date received from subcon',
  consultantResponseRef: 'Consultant response ref.', sustainabilityReview: 'Sustainability review',
  transmittalToSubcon: 'Transmittal to subcon', zone: 'Zone', level: 'Level', area: 'Area', package: 'Package', building: 'Building',
  mansionNo: 'Mansion no.', typeCode: 'Type',
};

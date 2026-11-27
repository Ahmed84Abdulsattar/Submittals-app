import type { StatusDescriptor } from '../components/badge/status';

/**
 * Example i-128 status codes for stories and tests only. In the app these come from the project's
 * code list (data), mapped to a tone through the KPI category.
 */
export const statusB: StatusDescriptor = { code: 'B', label: 'Approved', tone: 'approved' };
export const statusC: StatusDescriptor = {
  code: 'C',
  label: 'Revise and resubmit',
  tone: 'rejected',
};
export const statusUR: StatusDescriptor = {
  code: 'UR',
  label: 'Under review',
  tone: 'underReview',
};

export interface SampleSubmittal {
  id: string;
  reference: string;
  title: string;
  discipline: string;
  status: StatusDescriptor;
  submitted: string;
}

const statuses = [statusB, statusB, statusC, statusUR];
const disciplines = ['ARC', 'STR', 'MEC', 'ELE'];

export const sampleRows: SampleSubmittal[] = Array.from({ length: 12 }, (_, i) => ({
  id: `row-${i + 1}`,
  reference: `I128-SD-${String(i + 1).padStart(3, '0')}`,
  title: `Sample submittal ${i + 1}`,
  discipline: disciplines[i % disciplines.length] ?? 'ARC',
  status: statuses[i % statuses.length] ?? statusB,
  submitted: `2026-0${(i % 9) + 1}-1${i % 9}`,
}));

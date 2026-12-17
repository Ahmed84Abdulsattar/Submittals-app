import { kpiMessages } from './messages';

/** The API labels rows without a value "?": show them as "Unassigned" (always last in the charts and lists). */
export const displayLabel = (label: string): string => (label.trim() === '?' ? kpiMessages.buckets.unassigned : label);

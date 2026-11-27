export interface FilterChip {
  /** Stable id the app uses to clear the filter. */
  id: string;
  /** Filter name, e.g. "Discipline". */
  label: string;
  /** Chosen value as text, e.g. "Architecture, Structure". */
  value: string;
}

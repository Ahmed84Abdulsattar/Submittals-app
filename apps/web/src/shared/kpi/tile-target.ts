/** What a figure opens in the register: its status letters, a flag, or the value of a bar. Total opens the page's own filters. */
export interface TileTarget {
  discipline?: string[];
  group?: string[];
  category?: string[];
  location2?: string[];
  status?: readonly string[];
  overdue?: boolean;
  /** The overdue rows of one age, in days. */
  overdueMin?: number;
  overdueMax?: number | null;
  lateVsPlan?: boolean;
}

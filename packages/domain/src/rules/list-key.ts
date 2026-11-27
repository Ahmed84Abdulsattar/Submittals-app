/** Lists lookups are case-insensitive after trim, spaces collapsed (import-mapping.md §8). */
export function listKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** A date column holds a calendar day as midnight UTC; these two go between it and `YYYY-MM-DD`. A null stays null. */
export function dayOfDateColumn(date: Date): string;
export function dayOfDateColumn(date: Date | null): string | null;
export function dayOfDateColumn(date: Date | null): string | null {
  return date === null ? null : date.toISOString().slice(0, 10);
}

export function dateColumnOf(day: string): Date;
export function dateColumnOf(day: string | null): Date | null;
export function dateColumnOf(day: string | null): Date | null {
  return day === null ? null : new Date(`${day}T00:00:00Z`);
}

/** A date column holds a calendar day as midnight UTC; these two go between it and `YYYY-MM-DD`. */
export const dayOfDateColumn = (date: Date): string => date.toISOString().slice(0, 10);
export const dateColumnOf = (day: string): Date => new Date(`${day}T00:00:00Z`);

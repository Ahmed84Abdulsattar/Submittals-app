/** Random UUID for new records (the backend will use database-generated ids). */
export const randomId = (): string => globalThis.crypto.randomUUID();

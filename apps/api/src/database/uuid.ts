const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Is the text a uuid? Anything else never reaches a uuid column (PostgreSQL answers 22P02 for it). */
export const isUuid = (value: string): boolean => UUID.test(value);
export const onlyUuids = (values: readonly string[]): string[] => values.filter(isUuid);

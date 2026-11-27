const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids are UUIDs in the database; anything else cannot match a row (and must not reach a `uuid` column). */
export const isUuid = (value: string): boolean => UUID.test(value);

export const onlyUuids = (values: readonly string[]): string[] => values.filter(isUuid);

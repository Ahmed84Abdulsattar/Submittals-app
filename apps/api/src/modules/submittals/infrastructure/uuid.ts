const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids in a URL come from the client: anything that is not a UUID cannot exist (404), and must not reach a uuid column. */
export const isUuid = (value: string): boolean => UUID.test(value);

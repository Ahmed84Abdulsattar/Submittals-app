const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An id that is not a UUID names nothing: the repositories answer "not found" instead of a database error. */
export const isUuid = (id: string): boolean => UUID.test(id);

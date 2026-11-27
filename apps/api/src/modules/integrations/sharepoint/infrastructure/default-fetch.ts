import type { FetchLike } from './graph/graph-http';

/** DI token of the fetch the Graph adapter uses; tests bind a fake tenant. */
export const GRAPH_FETCH = Symbol('GRAPH_FETCH');

/**
 * The runtime's fetch, the only HTTP client of the Graph adapter. Tests inject a fake tenant instead (ADR-0008, ADR-0009).
 */
// eslint-disable-next-line no-restricted-globals -- ADR-0009: the Graph adapter is the one place allowed to call the network
export const defaultFetch: FetchLike = (input, init) => fetch(input, init);

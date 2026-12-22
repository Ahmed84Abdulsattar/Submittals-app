import { describe, expect, it } from 'vitest';
import { GraphRequestError } from '../../domain/errors';
import { EntraClient } from './entra-client';
import { GRAPH_ROOT, GraphHttp, type FetchLike } from './graph-http';

const timedOut = (): DOMException => new DOMException('The operation timed out.', 'TimeoutError');

/** A server that never answers: the request ends only when its AbortSignal fires. */
const stalled: FetchLike = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(timedOut()));
  });

/** A server that sends the headers, then stalls in the middle of the body. */
const stalledBody: FetchLike = (_url, init) => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      init?.signal?.addEventListener('abort', () => controller.error(timedOut()));
    },
  });
  return Promise.resolve(new Response(body, { headers: { 'content-type': 'application/json' } }));
};

const tokens = { accessToken: () => Promise.resolve('token') };
const noSleep = () => Promise.resolve();
const SHORT = { jsonMs: 50, bytesMs: 80 };

const failure = async (work: Promise<unknown>): Promise<GraphRequestError> => {
  const error: unknown = await work.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(GraphRequestError);
  return error as GraphRequestError;
};

describe('Graph and Entra requests have a timeout', () => {
  it('a Graph call that never answers fails as TIMEOUT instead of hanging', async () => {
    const http = new GraphHttp(stalled, tokens, noSleep, SHORT);
    const error = await failure(http.json(`${GRAPH_ROOT}/sites/x`));
    expect(error).toMatchObject({ status: 0, graphCode: 'TIMEOUT' });
    expect(error.message).toContain('/v1.0/sites/x timed out');
  });

  it('a download that stalls in the middle of the body fails as TIMEOUT', async () => {
    const http = new GraphHttp(stalledBody, tokens, noSleep, SHORT);
    expect(await failure(http.bytes(`${GRAPH_ROOT}/drives/d/items/i/content`, 1024))).toMatchObject({ graphCode: 'TIMEOUT' });
  });

  it('a token request that never answers fails as TIMEOUT, and its body is read under the same timeout', async () => {
    for (const fetcher of [stalled, stalledBody]) {
      const entra = new EntraClient(fetcher, 'tenant', 'client', 'secret', 50);
      expect(await failure(entra.clientCredentials())).toMatchObject({ status: 0, graphCode: 'TIMEOUT' });
    }
  });
});

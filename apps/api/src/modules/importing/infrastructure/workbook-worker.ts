import { parentPort } from 'node:worker_threads';
import { ImportLimitError } from '@innovo/importer';
import { WORKBOOK_JOBS, type WorkbookJobKind } from '../application/workbook-jobs';
import type { WorkerReply } from './workbook-thread-pool';

/**
 * Entry of one workbook reader thread (security review L7; tsdown entry `workbook-worker`). Runs the named job of
 * WORKBOOK_JOBS on the bytes it is sent and posts the plain-data result back; nothing else is loaded here (no Nest, no
 * database), so a crash or an out-of-memory parse ends this thread only.
 */
interface Request {
  readonly id: number;
  readonly kind: WorkbookJobKind;
  readonly input: never;
}

function run(request: Request): WorkerReply {
  try {
    const job: (input: never) => unknown = WORKBOOK_JOBS[request.kind];
    return { id: request.id, ok: true, value: job(request.input) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { id: request.id, ok: false, message, limit: error instanceof ImportLimitError ? error.code : null };
  }
}

parentPort?.on('message', (request: Request) => parentPort?.postMessage(run(request)));

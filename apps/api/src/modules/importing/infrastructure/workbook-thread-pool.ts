import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { ImportLimitError, type ImportLimitCode } from '@innovo/importer';
import type { OnModuleDestroy } from '@nestjs/common';
import type { WorkbookJobInput, WorkbookJobKind, WorkbookJobOutput, WorkbookReader } from '../application/workbook-jobs';
import { WorkbookReaderBusyError, WorkbookReaderStoppedError } from '../domain/errors';

/** What the worker thread answers (workbook-worker.ts): the job's plain-data result, or why it failed. */
export type WorkerReply =
  | { readonly id: number; readonly ok: true; readonly value: unknown }
  | { readonly id: number; readonly ok: false; readonly message: string; readonly limit: ImportLimitCode | null };

export interface WorkbookPoolOptions {
  /** Worker threads (1-2: parsing is CPU-bound, the API keeps a core for requests). */
  readonly size: number;
  /** Jobs that may wait for a free thread; one more is refused (429 WORKBOOK_READER_BUSY). */
  readonly maxQueue: number;
  /** A job running longer is stopped and its thread replaced: the file is treated as hostile. */
  readonly timeoutMs: number;
  /** Heap of one worker thread: a workbook that needs more ends that thread only, never the API. */
  readonly maxHeapMb: number;
  readonly retryAfterSeconds: number;
  readonly script: URL;
  readonly execArgv: readonly string[];
}

interface Job {
  readonly id: number;
  readonly kind: WorkbookJobKind;
  readonly input: unknown;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
}

interface Slot {
  worker: Worker | null;
  job: Job | null;
  timer: NodeJS.Timeout | null;
}

/**
 * The worker script next to this file: `workbook-worker.ts` (run through tsx) when the API runs from source (tests,
 * tsx), `workbook-worker.js` beside the bundle in dist/ (tsdown entry `workbook-worker`, ADR-0014 build).
 */
export function workbookWorkerScript(here: string = import.meta.url): Pick<WorkbookPoolOptions, 'script' | 'execArgv'> {
  return here.endsWith('.ts')
    ? { script: new URL('./workbook-worker.ts', here), execArgv: ['--import', 'tsx'] }
    : { script: new URL('./workbook-worker.js', here), execArgv: [] };
}

export function defaultPoolOptions(): WorkbookPoolOptions {
  return {
    size: Math.max(1, Math.min(2, availableParallelism() - 1)),
    maxQueue: 4,
    timeoutMs: 120_000,
    maxHeapMb: 1024,
    retryAfterSeconds: 5,
    ...workbookWorkerScript(),
  };
}

const unreadable = (): ImportLimitError =>
  new ImportLimitError('ARCHIVE_LIMITS_EXCEEDED', 'The workbook could not be read within the time and memory limits of the server');

function failureOf(reply: Extract<WorkerReply, { ok: false }>): Error {
  return reply.limit === null ? new Error(reply.message) : new ImportLimitError(reply.limit, reply.message);
}

/**
 * Reads uploaded workbooks in a small pool of worker threads (security review L7), so a large or hostile file never
 * blocks the event loop of the API. Bounded: `size` threads, `maxQueue` waiting jobs, then 429. Threads start on first
 * use and do not keep the process alive; a thread that crashes or times out is replaced on the next job.
 */
export class WorkbookThreadPool implements WorkbookReader, OnModuleDestroy {
  private readonly slots: Slot[];
  private readonly queue: Job[] = [];
  private nextId = 1;
  private closed = false;

  constructor(private readonly options: WorkbookPoolOptions = defaultPoolOptions()) {
    this.slots = Array.from({ length: options.size }, () => ({ worker: null, job: null, timer: null }));
  }

  read<K extends WorkbookJobKind>(kind: K, input: WorkbookJobInput<K>): Promise<WorkbookJobOutput<K>> {
    return new Promise<WorkbookJobOutput<K>>((resolve, reject) => {
      if (this.closed) return reject(new WorkbookReaderStoppedError());
      // The worker answers with the job's own output type (WORKBOOK_JOBS[kind]), structured-cloned.
      const job: Job = { id: this.nextId++, kind, input, resolve: (value) => resolve(value as WorkbookJobOutput<K>), reject };
      const idle = this.slots.find((slot) => slot.job === null);
      if (idle !== undefined) return this.start(idle, job);
      if (this.queue.length >= this.options.maxQueue) return reject(new WorkbookReaderBusyError(this.options.retryAfterSeconds));
      this.queue.push(job);
    });
  }

  /** Jobs running or waiting (tests, diagnostics). */
  get load(): { readonly running: number; readonly waiting: number } {
    return { running: this.slots.filter((slot) => slot.job !== null).length, waiting: this.queue.length };
  }

  async onModuleDestroy(): Promise<void> {
    this.closed = true;
    for (const job of this.queue.splice(0)) job.reject(new WorkbookReaderStoppedError());
    await Promise.all(this.slots.map((slot) => slot.worker?.terminate()));
  }

  private start(slot: Slot, job: Job): void {
    slot.job = job;
    slot.worker ??= this.spawn(slot);
    slot.timer = setTimeout(() => this.fail(slot, unreadable(), true), this.options.timeoutMs);
    slot.worker.postMessage({ id: job.id, kind: job.kind, input: job.input });
  }

  private spawn(slot: Slot): Worker {
    const worker = new Worker(this.options.script, {
      execArgv: [...this.options.execArgv],
      resourceLimits: { maxOldGenerationSizeMb: this.options.maxHeapMb },
    });
    worker.unref();
    worker.on('message', (reply: WorkerReply) => this.answer(slot, reply));
    // A crash (out of memory included) ends the thread: the running job fails, the next one gets a new thread.
    worker.on('error', () => undefined);
    worker.on('exit', () => {
      if (slot.worker !== worker) return;
      slot.worker = null;
      if (slot.job !== null) this.fail(slot, unreadable(), false);
    });
    return worker;
  }

  private answer(slot: Slot, reply: WorkerReply): void {
    const job = slot.job;
    if (job === null || job.id !== reply.id) return;
    this.finish(slot);
    if (reply.ok) job.resolve(reply.value);
    else job.reject(failureOf(reply));
    this.next(slot);
  }

  private fail(slot: Slot, error: Error, terminate: boolean): void {
    const job = slot.job;
    if (job === null) return;
    this.finish(slot);
    if (terminate && slot.worker !== null) {
      void slot.worker.terminate();
      slot.worker = null;
    }
    job.reject(error);
    this.next(slot);
  }

  private finish(slot: Slot): void {
    if (slot.timer !== null) clearTimeout(slot.timer);
    slot.timer = null;
    slot.job = null;
  }

  private next(slot: Slot): void {
    const waiting = this.queue.shift();
    if (waiting !== undefined && !this.closed) this.start(slot, waiting);
  }
}

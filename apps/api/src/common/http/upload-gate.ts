import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { finalize, from, switchMap, throwError, type Observable } from 'rxjs';
import { ConcurrencyGate, GateFullError, type Release } from './concurrency-gate';
import { BUSY_RETRY_AFTER_SECONDS, busyProblem } from './heavy-route';

/**
 * Multipart uploads in progress at once in this process, per kind (attachments and photos; Excel logs). Each upload is
 * buffered whole in memory (attachments up to 50 MB) before its handler runs, so the number of them, not only their
 * size, bounds the memory they take.
 */
export const UPLOAD_MAX_CONCURRENT = 3;

/** Why a request got no upload slot. */
type Refusal = 'FULL' | 'ALREADY_UPLOADING';

const REFUSALS: Readonly<Record<Refusal, string>> = {
  FULL: 'The server is busy receiving other uploads. Try again in a few seconds.',
  ALREADY_UPLOADING: 'Your previous upload is still in progress. Try again when it is done.',
};

/**
 * Upload slots of one kind in this process: at most `maxConcurrent` bodies at once, no queue, and one per user, so a
 * user who sends several slow bodies cannot take every slot from the others.
 */
export class UploadSlots {
  private readonly gate: ConcurrencyGate;
  private readonly users = new Set<string>();

  constructor(maxConcurrent: number = UPLOAD_MAX_CONCURRENT) {
    this.gate = new ConcurrencyGate({ maxConcurrent, maxQueued: 0, queueTimeoutMs: 1 });
  }

  get load(): { readonly running: number; readonly waiting: number } {
    return this.gate.load;
  }

  /**
   * A slot for the caller, or why not. The user is reserved before the first `await`, so two requests of one user that
   * arrive together cannot both pass. The release is idempotent.
   */
  async take(userId: string | undefined): Promise<Release | Refusal> {
    if (userId !== undefined && this.users.has(userId)) return 'ALREADY_UPLOADING';
    if (userId !== undefined) this.users.add(userId);
    const leave = () => {
      if (userId !== undefined) this.users.delete(userId);
    };
    try {
      const release = await this.gate.acquire();
      let done = false;
      return () => {
        if (done) return;
        done = true;
        release();
        leave();
      };
    } catch (error) {
      leave();
      if (error instanceof GateFullError) return 'FULL';
      throw error;
    }
  }
}

/**
 * The upload slots of the process, one set per kind: slow 50 MB attachments on a site link never hold up an Excel log
 * import, and the other way round.
 */
export const UPLOAD_SLOTS = {
  /** Attachments and project photos. */
  files: new UploadSlots(),
  /** Excel logs (unified and legacy), read by the importer. */
  workbooks: new UploadSlots(),
} as const;

/** Holds a slot from before the body is read until the response is done; no slot answers 503 at once. */
class UploadGateInterceptor implements NestInterceptor {
  constructor(private readonly slots: UploadSlots) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    // The auth guard runs before interceptors: the signed-in user is known here.
    const userId = http.getRequest<Request>().auth?.user.id;
    return from(this.slots.take(userId)).pipe(
      switchMap((slot) => {
        if (typeof slot === 'function') return next.handle().pipe(finalize(slot));
        http.getResponse<Response>().setHeader('Retry-After', String(BUSY_RETRY_AFTER_SECONDS));
        return throwError(() => busyProblem(REFUSALS[slot]));
      }),
    );
  }
}

/**
 * The interceptor to list BEFORE the route's FileInterceptor in the same `@UseInterceptors(...)`, so the slot is taken
 * before multer buffers the file: `@UseInterceptors(UploadGate(), FileInterceptor('file', ...))`; log uploads pass
 * `UPLOAD_SLOTS.workbooks`.
 */
export function UploadGate(slots: UploadSlots = UPLOAD_SLOTS.files): NestInterceptor {
  return new UploadGateInterceptor(slots);
}

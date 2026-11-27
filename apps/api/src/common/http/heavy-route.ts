import type { ProblemCode } from '@innovo/contracts';
import {
  Inject,
  Injectable,
  UseInterceptors,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { from, switchMap, finalize, catchError, throwError, type Observable } from 'rxjs';
import { ProblemException } from '../problem/problem.exception';
import { ConcurrencyGate, GateFullError } from './concurrency-gate';

/** The answer of a capacity guard (D68): the portfolio gate is full, or no database connection came free in time. */
export const BUSY_PROBLEM: ProblemCode = 'SERVICE_BUSY';
/** Seconds a client waits before it asks again. */
export const BUSY_RETRY_AFTER_SECONDS = 5;
/** Default wait in a gate's queue (PORTFOLIO_QUEUE_WAIT_MS): served within ~8 s, or refused, never a client timeout. */
export const DEFAULT_QUEUE_WAIT_MS = 5_000;
/** Exports that may wait for the export slot (small: each holds every project's rows plus a workbook in memory). */
export const EXPORT_MAX_QUEUED = 2;

/** The process-wide gate of the heavy portfolio routes (one instance in CommonModule, shared by every module). */
export const PORTFOLIO_GATE = Symbol('PORTFOLIO_GATE');
/** The process-wide gate of the portfolio export (D68: 2 exports at 40 projects reached 2.5 GB RSS). */
export const PORTFOLIO_EXPORT_GATE = Symbol('PORTFOLIO_EXPORT_GATE');

export function busyProblem(detail: string): ProblemException {
  return new ProblemException(BUSY_PROBLEM, detail, [{ path: '', message: detail, code: 'SERVER_BUSY' }]);
}

/** Runs the handler inside a slot of `gate`; a full gate answers 503 SERVICE_BUSY with Retry-After, the handler unrun. */
function throughGate(gate: ConcurrencyGate, context: ExecutionContext, next: CallHandler, detail: string): Observable<unknown> {
  return from(gate.acquire()).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof GateFullError)) return throwError(() => error);
      context.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(BUSY_RETRY_AFTER_SECONDS));
      return throwError(() => busyProblem(detail));
    }),
    switchMap((release) => next.handle().pipe(finalize(release))),
  );
}

/**
 * Lets at most PORTFOLIO_MAX_CONCURRENT heavy portfolio requests run at once in this process (a few more wait at most
 * PORTFOLIO_QUEUE_WAIT_MS); the rest answer 503 SERVICE_BUSY with Retry-After at once, instead of all of them holding
 * the connection pool and the event loop for seconds (D68: P2028 failures and memory over the container limit).
 */
@Injectable()
export class HeavyRouteInterceptor implements NestInterceptor {
  constructor(@Inject(PORTFOLIO_GATE) private readonly gate: ConcurrencyGate) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return throughGate(this.gate, context, next, 'The server is busy with other portfolio requests. Try again in a few seconds.');
  }
}

/** The export's own gate (PORTFOLIO_EXPORT_MAX_CONCURRENT, default 1), taken BEFORE the portfolio gate. */
@Injectable()
export class HeavyExportInterceptor implements NestInterceptor {
  constructor(@Inject(PORTFOLIO_EXPORT_GATE) private readonly gate: ConcurrencyGate) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return throughGate(this.gate, context, next, 'Another portfolio export is being prepared. Try again in a few seconds.');
  }
}

/** Marks a route as a heavy portfolio read (every project's rows loaded and computed): it goes through the gate. */
export const HeavyRoute = (): MethodDecorator & ClassDecorator => UseInterceptors(HeavyRouteInterceptor);

/**
 * The portfolio export: first its own gate (one at a time), then the portfolio gate (so it also counts against
 * PORTFOLIO_MAX_CONCURRENT). Always in that order, so the two gates can never wait on each other.
 */
export const HeavyExportRoute = (): MethodDecorator & ClassDecorator => UseInterceptors(HeavyExportInterceptor, HeavyRouteInterceptor);

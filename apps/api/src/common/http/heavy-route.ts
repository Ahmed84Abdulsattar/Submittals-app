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
/** Excel exports that may wait for the export slot (small: each builds its styled workbook whole in memory). */
export const EXPORT_MAX_QUEUED = 2;

/** The process-wide gate of the heavy portfolio routes (one instance in CommonModule, shared by every module). */
export const PORTFOLIO_GATE = Symbol('PORTFOLIO_GATE');
/**
 * The process-wide gate of the Excel exports (D68: workbooks are built whole in memory; ADR-0031: the exports are one
 * project each, register and corrections).
 */
export const EXPORT_GATE = Symbol('EXPORT_GATE');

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

/** The Excel exports' gate: PORTFOLIO_EXPORT_MAX_CONCURRENT (concurrent Excel exports, default 1) run, EXPORT_MAX_QUEUED wait. */
@Injectable()
export class ExportGateInterceptor implements NestInterceptor {
  constructor(@Inject(EXPORT_GATE) private readonly gate: ConcurrencyGate) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return throughGate(this.gate, context, next, 'Another Excel export is being prepared. Try again in a few seconds.');
  }
}

/** Marks a route as a heavy portfolio read (every project's rows loaded and computed): it goes through the gate. */
export const HeavyRoute = (): MethodDecorator & ClassDecorator => UseInterceptors(HeavyRouteInterceptor);

/**
 * An Excel export of one project (ADR-0031): through the export gate only. It reads one project, so it does not count
 * against the portfolio gate; the gate caps the workbooks held in memory at once (503 SERVICE_BUSY beyond it).
 */
export const ExcelExportRoute = (): MethodDecorator & ClassDecorator => UseInterceptors(ExportGateInterceptor);

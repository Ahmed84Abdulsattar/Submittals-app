import pg from 'pg';

/**
 * Records the SQL the app sends while a capture is open (D63 performance tests): `pg.Client.prototype.query` is wrapped,
 * which the Prisma driver adapter (`@prisma/adapter-pg`, same `pg` package) and pg-boss both go through. Each statement
 * keeps its parameters, the session settings of its transaction (the app's `set_config('app.user_id' / 'app.user_role')`,
 * so a replay sees the same rows under row-level security), the client-side time and the row count.
 */
export interface CapturedQuery {
  readonly text: string;
  readonly values: readonly unknown[];
  readonly userId: string;
  readonly role: string;
  readonly ms: number;
  readonly rows: number;
  /** The label of the request being made when the statement was sent. */
  readonly label: string;
}

type QueryFn = (this: pg.Client, ...args: unknown[]) => unknown;
interface Result {
  readonly rowCount?: number | null;
}
interface QueryConfig {
  readonly text?: string;
  readonly values?: readonly unknown[];
}

const CONTROL = /^\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|SET |SHOW |DEALLOCATE)/i;
const SETTINGS = /set_config\('app\.user_id'/;

export class SqlCapture {
  private readonly captured: CapturedQuery[] = [];
  private readonly settings = new WeakMap<pg.Client, { userId: string; role: string }>();
  private original: QueryFn | null = null;
  private label = '';

  start(): void {
    const proto = pg.Client.prototype as unknown as { query: QueryFn };
    const original = proto.query;
    this.original = original;
    const observe = (client: pg.Client, text: string, values: readonly unknown[]) => this.observe(client, text, values);
    proto.query = function captured(this: pg.Client, ...args: unknown[]): unknown {
      const { text, values } = statementOf(args);
      const done = text === '' ? null : observe(this, text, values);
      const last = args[args.length - 1];
      // pg-pool calls client.query(config, values, callback); Prisma's transactions await the promise form.
      if (done !== null && typeof last === 'function') {
        const callback = last as (err: unknown, res: unknown) => void;
        args[args.length - 1] = (err: unknown, res: unknown) => {
          if (err === null || err === undefined) done(res as Result);
          callback(err, res);
        };
      }
      const result = original.apply(this, args);
      if (done !== null && result instanceof Promise) result.then((res: Result) => done(res), () => undefined);
      return result;
    };
  }

  /** Restores the driver and returns (and forgets) what was captured since the last stop. */
  stop(): CapturedQuery[] {
    if (this.original !== null) (pg.Client.prototype as unknown as { query: QueryFn }).query = this.original;
    this.original = null;
    return this.captured.splice(0);
  }

  /** Statements sent from now on are attributed to `label` (one HTTP request at a time). */
  during(label: string): void {
    this.label = label;
  }

  /** Returns what to call with the result, or null for statements that are not recorded. */
  private observe(client: pg.Client, text: string, values: readonly unknown[]): ((res: Result) => void) | null {
    if (SETTINGS.test(text)) {
      this.settings.set(client, { userId: String(values[0] ?? ''), role: String(values[1] ?? '') });
      return null;
    }
    if (CONTROL.test(text)) return null;
    const context = this.settings.get(client) ?? { userId: '', role: '' };
    const started = performance.now();
    const label = this.label;
    return (res) => this.captured.push({ text, values, ...context, ms: performance.now() - started, rows: res.rowCount ?? 0, label });
  }
}

function statementOf(args: readonly unknown[]): { text: string; values: readonly unknown[] } {
  const [first, second] = args;
  if (typeof first === 'string') return { text: first, values: Array.isArray(second) ? second : [] };
  if (typeof first === 'object' && first !== null && 'text' in first) {
    const config = first as QueryConfig;
    return { text: config.text ?? '', values: config.values ?? (Array.isArray(second) ? second : []) };
  }
  return { text: '', values: [] };
}

import { type DynamicModule, Global, Module } from '@nestjs/common';

/**
 * Time source. Business dates (report date "today", ended months) are calendar dates in the configured
 * business time zone (BUSINESS_TIME_ZONE), never the server's local time. Tests bind a fixed clock.
 */
export interface Clock {
  now(): Date;
  /** Today's calendar date in the business time zone, `YYYY-MM-DD` (the report date passed to @innovo/domain). */
  today(): string;
}

export const CLOCK = Symbol('CLOCK');

export const isoDateIn = (instant: Date, timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    instant,
  );

export class SystemClock implements Clock {
  constructor(private readonly timeZone: string) {}

  now(): Date {
    return new Date();
  }

  today(): string {
    return isoDateIn(this.now(), this.timeZone);
  }
}

/** A clock pinned to one instant (tests, e.g. report date 2026-10-19). */
export class FixedClock implements Clock {
  constructor(
    private readonly instant: Date,
    private readonly timeZone = 'UTC',
  ) {}

  now(): Date {
    return new Date(this.instant);
  }

  today(): string {
    return isoDateIn(this.instant, this.timeZone);
  }
}

/**
 * FIXED_TODAY (live contract tests only): the business date is pinned to `day`, while `now()` stays the real time.
 * Timestamps (sessions, audit, versions) must stay real because the HTTP edge compares session expiry with the real
 * time; only the report date and the month logic, which read `today()`, move.
 */
export class PinnedDayClock implements Clock {
  constructor(
    private readonly day: string,
    private readonly realNow: () => number = Date.now,
  ) {}

  now(): Date {
    return new Date(this.realNow());
  }

  today(): string {
    return this.day;
  }
}

@Global()
@Module({})
export class ClockModule {
  static forRoot(clock: Clock): DynamicModule {
    return { module: ClockModule, providers: [{ provide: CLOCK, useValue: clock }], exports: [CLOCK] };
  }
}

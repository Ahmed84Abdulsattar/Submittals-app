import { MonthAlreadyClosedError } from '@innovo/domain';
import { Injectable } from '@nestjs/common';

/** Test helper for the HTTP layer tests: throws the failures the exception filter must translate. */
@Injectable()
export class DomainErrorProbe {
  throwDomain(): never {
    throw new MonthAlreadyClosedError('2026-09');
  }

  throwUnknown(): never {
    throw new Error('database password is hunter2');
  }
}

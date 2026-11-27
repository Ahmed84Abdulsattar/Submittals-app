import type { MonthAwaitingCloseList } from '@innovo/contracts';
import { Controller, Get, Inject } from '@nestjs/common';
import { RequirePermission } from '../../../common';
import { ListMonthsAwaitingClose } from '../application/months-awaiting-close';

/** Ended months no admin has closed yet, over every active project: the Import page's "Needs your attention" (D62). */
@Controller('months')
export class MonthsController {
  constructor(@Inject(ListMonthsAwaitingClose) private readonly awaiting: ListMonthsAwaitingClose) {}

  @Get('awaiting-close')
  @RequirePermission('snapshot:close')
  awaitingClose(): Promise<MonthAwaitingCloseList> {
    return this.awaiting.execute();
  }
}

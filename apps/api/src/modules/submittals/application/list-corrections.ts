import type { CorrectionListQuery, CorrectionPage } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { SubmittalNotFoundError } from '../domain/errors';
import { pageOf, pageWindow } from './paging';
import {
  CORRECTION_REPOSITORY,
  ROW_REPOSITORY,
  type CorrectionFilter,
  type CorrectionRepository,
  type RowRepository,
} from './ports';
import { presentCorrection } from './present-correction';

/** The row audit trail shows everything, so one page holds them all (a row has few corrections). */
const ROW_TRAIL_PAGE_SIZE = 200;

/** GET .../corrections (project audit trail; `?status=CONFLICT` is the Technical Manager's review list), newest first. */
@Injectable()
export class ListCorrections {
  constructor(@Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository) {}

  async execute(projectId: string, query: CorrectionListQuery): Promise<CorrectionPage> {
    const window = pageWindow(query);
    const filter: CorrectionFilter = {
      status: query.status,
      logType: query.logType,
      field: query.field,
    };
    const { items, total } = await this.corrections.list(projectId, filter, window);
    return pageOf(items.map(presentCorrection), total, window);
  }
}

/** GET .../submittals/{id}/corrections: the row's audit trail, newest first, resolved ones included. */
@Injectable()
export class ListRowCorrections {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
  ) {}

  async execute(projectId: string, submittalId: string): Promise<CorrectionPage> {
    if ((await this.rows.findById(projectId, submittalId)) === null)
      throw new SubmittalNotFoundError(submittalId);
    const window = pageWindow({ pageSize: ROW_TRAIL_PAGE_SIZE });
    const { items, total } = await this.corrections.list(projectId, { submittalId }, window);
    return pageOf(items.map(presentCorrection), total, window);
  }
}

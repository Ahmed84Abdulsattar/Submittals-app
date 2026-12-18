import { IsoMonthSchema, logTypeQueryFromParams, type LogTypeQuery } from '@innovo/contracts';
import { ZodBody, ZodQuery } from '../../../common';

/** `:month` of a path: YYYY-MM, else 400 with the field problem. */
export const monthPipe = new ZodBody(IsoMonthSchema);

/** `?logType=` (ONE log type, SD when absent, D40): month list, versions, exports and the portfolio snapshot. */
export const logTypeQuery = new ZodQuery<LogTypeQuery>(logTypeQueryFromParams);

import type { DataCheckId, DataChecks } from '@innovo/contracts';

/** The names that look alike: a list of its own beside the mistakes. */
export const LOOK_ALIKE = 'LOOK_ALIKE';
export type FixKind = DataCheckId | typeof LOOK_ALIKE;

/** Everything the lists of a tab hold together: the number on the tab is the sum of the numbers under it. */
export const listedIn = (groups: readonly { count: number }[]): number => groups.reduce((sum, g) => sum + g.count, 0);

export const toFixIn = ({ groups, lookAlikes }: DataChecks): number => listedIn(groups) + lookAlikes.length;

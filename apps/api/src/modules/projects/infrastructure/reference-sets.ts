/**
 * Which reference sets apply to a project (pure, so the batched reader resolves many projects from one read):
 * the project's own set (its Lists sheet) when there is one, else the template-version default set (scope TEMPLATE) of
 * the project's template version, else the oldest template set. Status codes need an own set WITH status codes (same
 * rule as the KPI view `v_project_status_codes`); disciplines always come from the template set (D48, ADR-0017 A3).
 */

export const TEMPLATE_SCOPE_KEY = 'TEMPLATE';

/** A reference set as read for the resolution, oldest first. */
export interface SetCandidate {
  readonly id: string;
  readonly projectId: string | null;
  readonly templateVersionId: string;
  readonly scopeKey: string;
  readonly statusCodes: number;
}

export interface AppliedSets {
  /** Categories and material items. */
  readonly lists: string | null;
  readonly statusCodes: string | null;
  readonly disciplines: string | null;
}

/** `sets` oldest first; `templateVersionId` null when the project has none (or does not exist). */
export function appliedSets(
  projectId: string,
  templateVersionId: string | null,
  sets: readonly SetCandidate[],
): AppliedSets {
  const templates = sets.filter((s) => s.scopeKey === TEMPLATE_SCOPE_KEY);
  const ofVersion = templateVersionId === null ? undefined : templates.find((s) => s.templateVersionId === templateVersionId);
  const template = (ofVersion ?? templates[0])?.id ?? null;
  const own = sets.filter((s) => s.projectId === projectId);
  return {
    lists: own[0]?.id ?? template,
    statusCodes: own.find((s) => s.statusCodes > 0)?.id ?? template,
    disciplines: template,
  };
}

/** Groups rows by a key, keeping their order inside each group. */
export function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [row]);
    else group.push(row);
  }
  return groups;
}

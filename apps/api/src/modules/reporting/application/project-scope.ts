/**
 * The projects a portfolio request covers: visible to the caller and, when the request names some, among those.
 * Membership through sets built once (not a scan of the id lists for every project).
 */
export function inProjectScope(
  visibleProjectIds: readonly string[],
  askedProjectIds?: readonly string[],
): (project: { readonly id: string }) => boolean {
  const visible = new Set(visibleProjectIds);
  const asked = askedProjectIds === undefined || askedProjectIds.length === 0 ? null : new Set(askedProjectIds);
  return (project) => visible.has(project.id) && (asked === null || asked.has(project.id));
}

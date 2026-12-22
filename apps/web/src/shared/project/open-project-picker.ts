/** The project field of the scope bar (ADR-0026): the one place a project is chosen, at the top of every report page. */
const PROJECT_FIELD = '[data-testid="scope-bar"] [role="combobox"]';

/**
 * Brings the scope bar's project field into view, focuses it and opens its list, so "Choose a project" is one press
 * away from picking one. False when the page shows no project field (nothing to open).
 */
export function openProjectPicker(root: ParentNode = document): boolean {
  const field = root.querySelector<HTMLElement>(PROJECT_FIELD);
  if (!field || field.matches(':disabled')) return false;
  // Phones: the bar scrolls away with the page, so it is brought back first (jsdom has no scrollIntoView).
  field.scrollIntoView?.({ block: 'center' });
  field.focus();
  if (field.getAttribute('aria-expanded') !== 'true') field.click();
  return true;
}

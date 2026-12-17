import { fireEvent } from '@testing-library/react';

const listed = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')];

/** Tests only: opens a dropdown (Select, Combobox) and picks the option with this value, as a person does. */
export function chooseOption(field: HTMLElement, value: string): void {
  if (field.getAttribute('aria-expanded') !== 'true') fireEvent.click(field);
  const option = listed().find((o) => o.getAttribute('data-value') === value);
  if (!option) throw new Error(`No option "${value}" in: ${listed().map((o) => o.getAttribute('data-value')).join(', ')}`);
  fireEvent.click(option);
}

/** Tests only: what a dropdown offers, as shown. Closes it again. */
export function optionsOf(field: HTMLElement): (string | null)[] {
  fireEvent.click(field);
  const texts = listed().map((o) => o.textContent);
  fireEvent.keyDown(field, { key: 'Escape' });
  return texts;
}

/** Tests only: the value (not the text) a dropdown holds. */
export const chosenValue = (field: HTMLElement): string | null => field.getAttribute('data-value');

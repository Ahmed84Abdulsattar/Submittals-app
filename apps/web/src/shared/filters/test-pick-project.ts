import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterPaint } from '../navigation';

/** The Project picker (a combobox you can type into). */
export const projectPicker = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Project' });

/** The id of the chosen project ('' = all projects). */
export const chosenProject = () => projectPicker().dataset.value ?? '';

const optionOf = (id: string) => document.querySelector<HTMLElement>(`[role="option"][data-value="${id}"]`);

/** Chooses a project by id ('' = all projects), as a user does: open the list, press the option (once it is loaded). */
export async function pickProject(id: string): Promise<void> {
  const input = await screen.findByRole<HTMLInputElement>('combobox', { name: 'Project' });
  await waitFor(() => {
    if (input.getAttribute('aria-expanded') !== 'true') fireEvent.click(input);
    if (!optionOf(id)) throw new Error(`No project option "${id}" in the picker`);
  });
  fireEvent.click(optionOf(id) as HTMLElement);
  // The page hears of it once the picker has been drawn with the choice.
  await act(() => new Promise<void>((done) => afterPaint(done)));
}

/** Types into the picker (filters the list). */
export function typeInPicker(text: string): void {
  fireEvent.change(projectPicker(), { target: { value: text } });
}

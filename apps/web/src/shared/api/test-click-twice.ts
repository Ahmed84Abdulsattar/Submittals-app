import { act } from '@testing-library/react';

/** Tests only: a double click faster than the next render, which is how one save used to become two records. */
export function clickTwice(button: HTMLElement): void {
  act(() => {
    button.click();
    button.click();
  });
}

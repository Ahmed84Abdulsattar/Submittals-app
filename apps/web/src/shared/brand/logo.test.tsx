import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Logo } from './logo';

afterEach(cleanup);

describe('Logo', () => {
  it('names Innovo once and shows the white file only on dark', () => {
    const { container } = render(<Logo />);
    expect(screen.getAllByRole('img', { name: 'Innovo' })).toHaveLength(1);
    const files = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(files).toEqual(['/innovo-slate.svg', '/innovo-white.svg']);
    expect(container.querySelectorAll('img')[1]?.getAttribute('alt')).toBe('');
  });

  it('keeps the 120 x 26 proportions at any width', () => {
    const { container } = render(<Logo width={144} />);
    const img = container.querySelector('img');
    expect(img?.getAttribute('width')).toBe('144');
    expect(img?.getAttribute('height')).toBe('31');
  });
});

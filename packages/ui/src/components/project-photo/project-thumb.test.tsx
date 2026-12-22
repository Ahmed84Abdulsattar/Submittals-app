import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { clampFocal, focalPosition, focalText } from './focal';
import { ThumbPreview } from './photo-previews';
import { ProjectThumb } from './project-thumb';

describe('focal point helpers', () => {
  it('clamps to 0-100 with one decimal and maps to object-position', () => {
    expect(clampFocal({ x: -4, y: 140.06 })).toEqual({ x: 0, y: 100 });
    expect(clampFocal({ x: Number.NaN, y: 33.333 })).toEqual({ x: 50, y: 33.3 });
    expect(focalPosition({ x: 40, y: 30 })).toBe('40% 30%');
    expect(focalPosition(undefined)).toBe('50% 50%');
    expect(focalText({ x: 40.4, y: 29.6 })).toBe('40% across, 30% down');
  });
});

describe('ProjectThumb', () => {
  it('is decorative next to a name, and an image with a label on its own', () => {
    const { container, rerender } = render(<ProjectThumb photoUrl={null} code="i128" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstElementChild).toHaveAttribute('data-size', 'md');
    rerender(<ProjectThumb photoUrl={null} code="i128" size="sm" label="Tower Residences photo" />);
    expect(screen.getByRole('img', { name: 'Tower Residences photo' })).toHaveAttribute(
      'data-size',
      'sm',
    );
  });

  it('shows rings and the code without a photo, and the cropped photo on top once loaded', () => {
    const { container, rerender } = render(<ProjectThumb photoUrl={null} code="i125" />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container).toHaveTextContent('i125');
    rerender(<ProjectThumb photoUrl="/t.jpg" focal={{ x: 10, y: 90 }} code="i125" size="lg" />);
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img).toHaveStyle({ objectPosition: '10% 90%' });
    fireEvent.load(img);
    expect(img).toHaveAttribute('data-loaded');
    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('ProjectThumb code size', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/project-thumb-field.css'), 'utf8');
  const rule = /\.ui-thumb__code \{[^}]*font-size: min\(var\(--thumb-code-max, (\d+)px\), calc\(\(var\(--thumb-size, 36px\) - (\d+)px\) \/ \(var\(--thumb-chars, 4\) \* ([\d.]+)\)\)\)/.exec(css);
  const lgMax = /\[data-size='lg'\] \.ui-thumb__code \{\s*--thumb-code-max: (\d+)px/.exec(css);
  /** Advance of the widest digit of the brand face at weight 600, in em. */
  const WIDEST_DIGIT = 0.68;

  it('tells the stylesheet how many characters the code has', () => {
    const { container, rerender } = render(<ProjectThumb photoUrl={null} code="i100" size="sm" />);
    const chars = () => container.querySelector<HTMLElement>('.ui-thumb__code')?.style.getPropertyValue('--thumb-chars');
    expect(chars()).toBe('4');
    rerender(<ProjectThumb photoUrl={null} code="i100-B" size="sm" />);
    expect(chars()).toBe('6');
  });

  it('keeps a code of up to 6 characters inside the square at 28, 36 and 48 px', () => {
    expect(rule).not.toBeNull();
    const [max, clear, perChar] = [Number(rule?.[1]), Number(rule?.[2]), Number(rule?.[3])];
    for (const [size, cap] of [[28, max], [36, max], [48, Number(lgMax?.[1])]] as const) {
      for (let chars = 1; chars <= 6; chars += 1) {
        const fontSize = Math.min(cap, (size - clear) / (chars * perChar));
        expect(chars * WIDEST_DIGIT * fontSize, `${chars} characters at ${size}px`).toBeLessThanOrEqual(size - clear);
      }
    }
  });

  it('sizes the code in the stylesheet itself, not from a text token the theme reset removes', () => {
    expect(css).not.toMatch(/\.ui-thumb__code[^}]*var\(--text-/);
  });
});

describe('ThumbPreview', () => {
  it('shows one thumbnail per place, cropped at the focal point, with the place named beside it', () => {
    const places = [
      { size: 'lg', label: 'Project dashboard' },
      { size: 'sm', label: 'Lists and project picker' },
    ] as const;
    const { container } = render(<ThumbPreview url="/t.jpg" focal={{ x: 20, y: 70 }} code="i128" places={places} />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['i128Project dashboard', 'i128Lists and project picker']);
    expect([...container.querySelectorAll('.ui-thumb')].map((t) => t.getAttribute('data-size'))).toEqual(['lg', 'sm']);
    for (const img of container.querySelectorAll('.ui-thumb img')) expect(img).toHaveStyle({ objectPosition: '20% 70%' });
    expect(screen.getByRole('list')).toHaveClass('flex-wrap');
  });

  it('takes its own places and a column layout', () => {
    render(<ThumbPreview url="/t.jpg" code="i128" places={[{ size: 'md', label: 'Project switcher' }]} layout="column" />);
    expect(screen.getByRole('listitem')).toHaveTextContent('Project switcher');
    expect(screen.getByRole('list')).toHaveClass('flex-col');
    expect(screen.getByRole('list')).not.toHaveClass('flex-wrap');
  });
});

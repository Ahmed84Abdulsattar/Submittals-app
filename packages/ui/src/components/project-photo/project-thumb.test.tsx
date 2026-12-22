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

describe('ThumbPreview', () => {
  it('shows one thumbnail per place, cropped at the focal point, with the place named beside it', () => {
    const { container } = render(<ThumbPreview url="/t.jpg" focal={{ x: 20, y: 70 }} code="i128" />);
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

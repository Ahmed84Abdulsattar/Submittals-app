import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { clampFocal, focalPosition, focalText } from './focal';
import { ProjectHero } from './project-hero';
import { ProjectThumb } from './project-thumb';

const hero = {
  code: 'i128',
  title: 'Dubai Police Academy',
  accentLine: '2 Towers + Podium',
  monthLabel: 'November 2026',
  subtitle: 'Palm Developments · Shop Drawings register',
};

describe('focal point helpers', () => {
  it('clamps to 0-100 with one decimal and maps to object-position', () => {
    expect(clampFocal({ x: -4, y: 140.06 })).toEqual({ x: 0, y: 100 });
    expect(clampFocal({ x: Number.NaN, y: 33.333 })).toEqual({ x: 50, y: 33.3 });
    expect(focalPosition({ x: 40, y: 30 })).toBe('40% 30%');
    expect(focalPosition(undefined)).toBe('50% 50%');
    expect(focalText({ x: 40.4, y: 29.6 })).toBe('40% across, 30% down');
  });
});

describe('ProjectHero', () => {
  it('is the page heading with the code pill, the month pill, an aqua second line and the subtitle', () => {
    const { container } = render(<ProjectHero photoUrl={null} {...hero} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('Dubai Police Academy2 Towers + Podium');
    expect(h1.querySelector('.ui-photo-accent')).toHaveTextContent('2 Towers + Podium');
    expect(container.querySelector('.ui-photo-pill')).toHaveTextContent('Project i128');
    expect(screen.getByText('November 2026')).toHaveClass('ui-photo-pill--accent');
    expect(screen.getByText(hero.subtitle)).toHaveClass('ui-photo-subtitle');
    expect(container.querySelector('header')).toHaveClass('ui-photo-banner', 'ui-on-dark');
  });

  it('without a photo shows the deep-ocean surface with the brand rings and no image', () => {
    const { container } = render(<ProjectHero photoUrl={null} {...hero} />);
    expect(container.querySelector('.ui-photo-fallback svg circle')).not.toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the whole photo with nothing over it, once it has loaded', () => {
    const { container } = render(<ProjectHero photoUrl="/p.jpg" {...hero} />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveClass('ui-photo-whole');
    expect(img).not.toHaveAttribute('style');
    expect(container.querySelector('.ui-photo-fade')).toBeNull();
    expect(img).not.toHaveAttribute('data-loaded');
    fireEvent.load(img as HTMLImageElement);
    expect(img).toHaveAttribute('data-loaded');
  });

  it('keeps the brand surface when the photo fails, and shows no spinner meanwhile', () => {
    const { container } = render(<ProjectHero photoUrl="/broken.jpg" {...hero} />);
    expect(container.querySelector('.ui-spinner, [role="progressbar"]')).toBeNull();
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.ui-photo-fallback')).not.toBeNull();
  });

  it('marks code and title for the View Transition morph and renders actions at the end', () => {
    const { container } = render(
      <ProjectHero photoUrl={null} {...hero} actions={<button type="button">Edit</button>} />,
    );
    expect(container.querySelector('[data-shared="project-code"]')).toHaveTextContent('i128');
    expect(container.querySelector('[data-shared="project-name"]')).toHaveTextContent(
      'Dubai Police Academy',
    );
    expect(container.querySelector('.ui-photo-actions')).toContainElement(
      screen.getByRole('button', { name: 'Edit' }),
    );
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

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProjectCover } from './project-cover';

describe('ProjectCover (D47)', () => {
  it('draws the photo cover-cropped at the focal point, lazily, decorative by default', () => {
    const { container } = render(<ProjectCover photoUrl="/p.jpg" focal={{ x: 20, y: 80 }} code="i128" />);
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/p.jpg');
    expect(img?.getAttribute('loading')).toBe('lazy');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.style.objectPosition).toBe('20% 80%');
    expect(container.firstElementChild?.hasAttribute('data-photo')).toBe(true);
    expect(container.firstElementChild?.getAttribute('role')).toBeNull();
  });

  it('without a photo, or when it fails, is the ring tile with the code (no spinner)', () => {
    const { container, rerender } = render(<ProjectCover photoUrl={null} code="i125" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.ui-project-cover__code')?.textContent).toBe('i125');
    rerender(<ProjectCover photoUrl="/broken.jpg" code="i125" />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(container.firstElementChild?.hasAttribute('data-photo')).toBe(false);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it('can be named, and holds chips over the cover', () => {
    render(
      <ProjectCover photoUrl={null} code="i128" label="Tower Residences photo">
        <span>Active</span>
      </ProjectCover>,
    );
    expect(screen.getByRole('img', { name: 'Tower Residences photo' })).toBeTruthy();
    expect(screen.getByText('Active').parentElement?.className).toContain('ui-project-cover__chips');
  });
});

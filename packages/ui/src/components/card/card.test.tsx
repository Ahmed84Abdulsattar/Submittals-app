import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card } from './card';

describe('Card', () => {
  it('is a labelled region with a heading', () => {
    render(<Card title="Summary">Body</Card>);
    expect(screen.getByRole('region', { name: 'Summary' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Summary' })).toBeInTheDocument();
  });

  it('supports another heading level and an actions slot', () => {
    render(
      <Card title="Nested" headingLevel={3} actions={<button type="button">Act</button>}>
        Body
      </Card>,
    );
    expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Act' })).toBeInTheDocument();
  });
});

describe('Card hover', () => {
  it('a plain card does not react to the pointer: no lift, no glare, even with the old lift prop', () => {
    render(
      <Card title="A" lift>
        x
      </Card>,
    );
    const card = screen.getByRole('region', { name: 'A' });
    expect(card.className).not.toMatch(/ui-lift|ui-glare|ui-clickable/);
  });

  it('a clickable card shows the hover shadow affordance and its arrow', () => {
    render(
      <Card title="Open" interactive href="/x">
        x
      </Card>,
    );
    const link = screen.getByRole('link', { name: 'Open' });
    expect(link).toHaveClass('ui-clickable');
    expect(link.querySelector('svg')).not.toBeNull();
  });
});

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
  it('stays still by default and lifts only when asked (clickable cards)', () => {
    const { rerender } = render(<Card title="A">x</Card>);
    expect(screen.getByRole('region', { name: 'A' })).not.toHaveClass('ui-lift');
    rerender(
      <Card title="A" lift>
        x
      </Card>,
    );
    expect(screen.getByRole('region', { name: 'A' })).toHaveClass('ui-lift');
  });
});

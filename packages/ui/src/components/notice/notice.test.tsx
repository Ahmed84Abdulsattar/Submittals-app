import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Notice } from './notice';

describe('Notice', () => {
  it('is a note with an icon, its text and an optional title and action', () => {
    render(
      <Notice tone="warning" title="No location" action={<button type="button">Fix</button>}>
        Every row has no location.
      </Notice>,
    );
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('No location');
    expect(note).toHaveTextContent('Every row has no location.');
    expect(note.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Fix' })).toBeInTheDocument();
  });

  it('draws the tone as a bar at the inline start, never as the text colour', () => {
    render(<Notice tone="danger">The last sync failed.</Notice>);
    const note = screen.getByRole('note');
    expect(note).toHaveClass('border-s-[3px]', 'border-s-rejected', 'text-fg');
    expect(note.className).not.toMatch(/text-rejected/);
  });

  it('is named by its title, so an alert is announced and found by it', () => {
    render(
      <Notice tone="danger" role="alert" title="This file cannot be imported">
        The project code is the template placeholder.
      </Notice>,
    );
    expect(screen.getByRole('alert', { name: 'This file cannot be imported' })).toHaveTextContent('placeholder');
  });

  it('takes its name from the visible title element, not from a second copy of the text', () => {
    render(<Notice title="No location">Every row has no location.</Notice>);
    const note = screen.getByRole('note');
    const title = screen.getByText('No location');
    expect(title.id).not.toBe('');
    expect(note).toHaveAttribute('aria-labelledby', title.id);
    expect(note).not.toHaveAttribute('aria-label');
    expect(note).toHaveAccessibleName(title.textContent ?? '');
  });

  it('has no name without a title', () => {
    render(<Notice role="status">Saved.</Notice>);
    const status = screen.getByRole('status');
    expect(status).not.toHaveAttribute('aria-label');
    expect(status).not.toHaveAttribute('aria-labelledby');
    expect(status).not.toHaveAccessibleName();
  });

  it('can be a status when it follows an action', () => {
    render(<Notice role="status">Saved.</Notice>);
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
  });
});

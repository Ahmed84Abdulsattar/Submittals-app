import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { LessonControls } from '../lib/controls';
import { waiting } from '../test-utils';
import { LessonActions } from './lesson-actions';

afterEach(cleanup);

const other = { ...waiting, id: 'l2', title: 'Check crane reach' };

function show(running: LessonControls['running']) {
  const controls: LessonControls = {
    viewer: { id: 'u9', canApprove: true, canWrite: true },
    running,
    onStep: vi.fn(),
    onOpen: vi.fn(),
  };
  render(
    <>
      <section aria-label={waiting.title}>
        <LessonActions lesson={waiting} controls={controls} />
      </section>
      <section aria-label={other.title}>
        <LessonActions lesson={other} controls={controls} />
      </section>
    </>,
  );
}

it('while one step runs, every other button of the page waits (one hook serves every row)', () => {
  show({ lessonId: waiting.id, step: 'approve' });
  const running = within(screen.getByRole('region', { name: waiting.title }));
  const next = within(screen.getByRole('region', { name: other.title }));
  expect(running.getByRole('button', { name: /Approve/ }).getAttribute('aria-busy')).toBe('true');
  expect(running.getByRole('button', { name: /Return/ })).toHaveProperty('disabled', true);
  expect(next.getByRole('button', { name: /Approve/ })).toHaveProperty('disabled', true);
  expect(next.getByRole('button', { name: /Return/ })).toHaveProperty('disabled', true);
});

it('every button is live when nothing runs', () => {
  show(null);
  for (const button of screen.getAllByRole('button')) expect(button).toHaveProperty('disabled', false);
});

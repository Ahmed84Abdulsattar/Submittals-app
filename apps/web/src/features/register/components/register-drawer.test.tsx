import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { currentSearch } from '../test/navigation-mock';
import { approvedRow, pageOf, renderRegister, row } from '../test/harness';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(cleanup);

async function openRow(ref: string): Promise<HTMLElement> {
  const tr = (await screen.findByText(ref)).closest('tr');
  if (!tr) throw new Error('row not found');
  fireEvent.click(tr);
  return screen.findByRole('dialog', { name: ref });
}

describe('drawer: previous / next', () => {
  it('pages through the rows of the page with the buttons, ] and ↑', async () => {
    renderRegister();
    const dialog = await openRow('SD-ARC-001');
    expect(within(dialog).getByText('1 of 2 on this page')).toBeTruthy();
    expect((within(dialog).getByRole('button', { name: 'Previous submittal' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Next submittal' }));
    expect(await screen.findByRole('dialog', { name: 'SD-STR-002' })).toBeTruthy();
    await waitFor(() => expect(currentSearch().get('open')).toBe('s2'));

    fireEvent.keyDown(screen.getByRole('dialog', { name: 'SD-STR-002' }), { key: 'ArrowUp' });
    expect(await screen.findByRole('dialog', { name: 'SD-ARC-001' })).toBeTruthy();

    fireEvent.keyDown(screen.getByRole('dialog', { name: 'SD-ARC-001' }), { key: ']' });
    await waitFor(() => expect(currentSearch().get('open')).toBe('s2'));
  });

  it('leaves the arrow keys to the tabs', async () => {
    renderRegister();
    const dialog = await openRow('SD-ARC-001');
    const tab = within(dialog).getByRole('tab', { name: 'Details' });
    fireEvent.keyDown(tab, { key: 'ArrowDown' });
    expect(currentSearch().get('open')).toBe('s1');
  });

  it('closes with Escape and returns to the register', async () => {
    renderRegister();
    const dialog = await openRow('SD-ARC-001');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentSearch().get('open')).toBeNull();
  });
});

describe('drawer: review track and grouped fields', () => {
  it('draws the review span against the allowed days, the days over in rejected ink', async () => {
    const late = row({ daysUnderReview: 21, reviewPeriodDays: 14, dateReturned: '2026-09-22' });
    renderRegister({ getSubmittal: () => Promise.resolve(late), listSubmittals: () => Promise.resolve(pageOf([late])) });
    const dialog = await openRow('SD-ARC-001');
    const track = within(dialog).getByRole('region', { name: 'Review track' });
    for (const node of ['Planned', 'Submitted', 'Due', 'Returned']) expect(within(track).getByText(node)).toBeTruthy();
    expect(within(track).getByText('22 Sep 2026')).toBeTruthy();
    expect(within(track).getByText('21 days in review').className).toContain('text-rejected');
    expect(within(track).getByText(/7 over/)).toBeTruthy();
  });

  it('groups the fields and names the blank ones once, with the file’s own columns at the end', async () => {
    const custom = row({ customFields: { 'Zone code': 'Z-4' }, location1: 'Tower A' });
    renderRegister({ getSubmittal: () => Promise.resolve(custom), listSubmittals: () => Promise.resolve(pageOf([custom])) });
    const dialog = await openRow('SD-ARC-001');
    const item = within(dialog).getByRole('region', { name: 'Item' });
    expect(within(item).getByText('Tower A')).toBeTruthy();
    expect(within(dialog).getByRole('region', { name: 'Other columns in the file' }).textContent).toContain('Z-4');
    const notFilled = within(dialog).getByText('Not filled:').parentElement;
    expect(notFilled?.textContent).toContain('Subcontractor');
    expect(notFilled?.textContent).toContain('Folder link');
    // The track dates are not listed again for a viewer.
    expect(within(dialog).queryByText('Date submitted')).toBeNull();
  });
});

describe('table keys', () => {
  it('moves between rows with j / k and opens the revision ribbon with →', async () => {
    const resubmitted = row({ rev: 1 });
    const older = row({ id: 's0', rev: 0, revisionState: 'S', status: 'C', daysUnderReview: 21 });
    renderRegister({
      listSubmittals: () => Promise.resolve(pageOf([resubmitted, approvedRow])),
      listRevisions: () => Promise.resolve({ items: [older, resubmitted] }),
    });
    const first = (await screen.findByText('SD-ARC-001')).closest('tr') as HTMLElement;
    const second = screen.getByText('SD-STR-002').closest('tr') as HTMLElement;
    first.focus();
    fireEvent.keyDown(first, { key: 'j' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: 'k' });
    expect(document.activeElement).toBe(first);

    const tag = screen.getByRole('button', { name: /show revisions of SD-ARC-001$/ });
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(tag.getAttribute('aria-expanded')).toBe('true');
    // The expanded state is on the tag only: a plain table row may not carry aria-expanded (axe).
    expect(first.hasAttribute('aria-expanded')).toBe(false);
    const ribbon = await screen.findByRole('list', { name: 'Revisions of SD-ARC-001' });
    const rev0 = within(ribbon).getByRole('button', { name: 'R0 C 21 d: revision 0, Revise and Resubmit, 21 days in review' });
    expect(within(ribbon).getByRole('button', { name: /^R1 .*: revision 1, .*, latest$/ })).toBeTruthy();

    fireEvent.click(rev0);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    await waitFor(() => expect(currentSearch().get('open')).toBe('s0'));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    expect(tag.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('revisions tab ribbon', () => {
  it('shows every revision with its letter and days, the open one current', async () => {
    const older = row({ id: 's0', rev: 0, status: 'C', revisionState: 'S', daysUnderReview: 21 });
    renderRegister({ listRevisions: () => Promise.resolve({ items: [older, row({ rev: 1 })] }) });
    const dialog = await openRow('SD-ARC-001');
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Revisions' }));
    const ribbon = await within(dialog).findByRole('list', { name: 'Revision history' });
    const nodes = within(ribbon).getAllByRole('button');
    expect(nodes).toHaveLength(2);
    expect(nodes[0]?.textContent).toContain('Revision 0');
    expect(nodes[0]?.textContent).toContain('21 d');
    expect(nodes[1]?.getAttribute('aria-current')).toBe('true');
  });
});

describe('stack tag revision count (D39)', () => {
  it('shows "Rev 1 · 3" from the API revision count, and plain text for a Ref with one revision', async () => {
    renderRegister({
      listSubmittals: () =>
        Promise.resolve(pageOf([row({ rev: 1, revisionCount: 3 }), { ...approvedRow, rev: 2, revisionCount: 1 }])),
    });
    const tag = await screen.findByRole('button', { name: 'Rev 1, 3 revisions, show revisions of SD-ARC-001' });
    expect(tag.textContent).toBe('Rev 1· 3');
    // The name says it all: no hover-only tooltip.
    expect(tag.getAttribute('title')).toBeNull();
    expect(screen.queryByRole('button', { name: /show revisions of SD-STR-002$/ })).toBeNull();
    const plain = within(screen.getByText('SD-STR-002').closest('tr') as HTMLElement).getByText('Rev 2');
    expect(plain.tagName).toBe('SPAN');
    expect(plain.className).not.toContain('bg-');
  });

  it('hides the count on rows without one (frozen before D39), keeping the stack tag for Rev > 0', async () => {
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([row({ rev: 1 }), approvedRow])) });
    const tag = await screen.findByRole('button', { name: 'Rev 1, show revisions of SD-ARC-001' });
    expect(tag.textContent).toBe('Rev 1');
    expect(tag.getAttribute('title')).toBeNull();
    expect(screen.queryByTestId('revision-count')).toBeNull();
  });
});

describe('register toolbar fit', () => {
  it('sizes the Log segments to their labels (fit content), so the row fits at 1440 with the panel open', async () => {
    renderRegister();
    await screen.findByText('SD-ARC-001');
    expect(screen.getByRole('radiogroup', { name: 'Log' }).getAttribute('data-fit')).toBe('content');
  });
});

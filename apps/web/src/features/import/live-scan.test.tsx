import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveScan } from './components/live-scan';
import { useScanReveal } from './hooks/use-scan-reveal';
import { SCAN_BUDGET_MS, scanStages } from './lib/scan';
import { ENGINEER, chooseFile, openUpload, ready, renderImport, spy } from './test-utils';

vi.mock('next/navigation', () => ({ usePathname: () => '/import', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

const original = window.matchMedia;
afterEach(() => {
  cleanup();
  window.matchMedia = original;
  vi.useRealTimers();
});

/** A browser without reduced motion: canAnimate() is true. */
const allowMotion = () => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
};

describe('scanStages', () => {
  it('has the first stage active and nothing found before the answer', () => {
    const stages = scanStages(undefined, 0);
    expect(stages.map((s) => s.state)).toEqual(['active', 'waiting', 'waiting', 'waiting', 'waiting']);
    expect(stages.every((s) => s.value === null)).toBe(true);
  });

  it('resolves each stage to what the importer found, in order', () => {
    const a = ready();
    expect(scanStages(a, 2).map((s) => s.state)).toEqual(['done', 'done', 'active', 'waiting', 'waiting']);
    expect(scanStages(a, 5).map((s) => s.value)).toEqual([
      'Read · 379 rows',
      'Unified template',
      'Shop Drawings',
      'i128 Tower',
      '379 to import',
    ]);
  });

  it('names a project the import would create', () => {
    const a = ready({ project: { code: 'i121', name: 'Harbour', exists: false, projectId: null } });
    expect(scanStages(a, 5)[3]?.value).toBe('New · i121 Harbour');
  });
});

describe('useScanReveal', () => {
  it('shows everything at once when motion is not allowed', () => {
    const { result } = renderHook(() => useScanReveal(true, 'a'));
    expect(result.current).toEqual({ revealed: 5, complete: true });
  });

  it('adds at most 400 ms after the answer, and nothing before it', () => {
    allowMotion();
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ answered }) => useScanReveal(answered, 'a'), { initialProps: { answered: false } });
    expect(result.current).toEqual({ revealed: 0, complete: false });
    rerender({ answered: true });
    expect(result.current.revealed).toBe(1);
    for (let t = 0; t < 5; t += 1) act(() => vi.advanceTimersByTime(SCAN_BUDGET_MS / 5));
    expect(result.current).toEqual({ revealed: 5, complete: true });
  });

  it('starts again for another file', () => {
    allowMotion();
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ key }) => useScanReveal(true, key), { initialProps: { key: 'a' } });
    for (let t = 0; t < 5; t += 1) act(() => vi.advanceTimersByTime(SCAN_BUDGET_MS / 5));
    expect(result.current.complete).toBe(true);
    rerender({ key: 'b' });
    expect(result.current).toEqual({ revealed: 1, complete: false });
  });
});

describe('Upload panel live scan', () => {
  it('shows the stages and announces the reading while the importer works', async () => {
    let answer: (value: ReturnType<typeof ready>) => void = () => undefined;
    const analyseUpload = vi.fn(() => new Promise<ReturnType<typeof ready>>((resolve) => (answer = resolve)));
    renderImport(ENGINEER, { analyseUpload });
    await openUpload();
    chooseFile();
    const scan = await screen.findByRole('region', { name: 'Reading the file' });
    expect(within(scan).getByRole('status').textContent).toBe('Reading your file…');
    expect(within(scan).getByText('Reading the workbook')).toBeTruthy();
    expect(within(scan).getByText('Counting submittals')).toBeTruthy();
    expect(within(scan).getByTestId('scan-line')).toBeTruthy();
    act(() => answer(ready()));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Reading the file' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Import 379 submittals' })).toBeTruthy();
  });

  it('does not scan a refused file', async () => {
    const refused = { outcome: 'REFUSED' as const, fileName: 'log.xlsx', code: 'PROJECT_CODE_PLACEHOLDER' as const, message: 'Placeholder code.', project: null, logType: null };
    renderImport(ENGINEER, { analyseUpload: spy(refused) });
    await openUpload();
    chooseFile();
    expect(await screen.findByText('Placeholder code.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Reading the file' })).toBeNull();
  });
});

describe('LiveScan sheet list (D39)', () => {
  it('lists every sheet under the workbook stage once it is read: used or ignored, with its rows', () => {
    const a = ready({
      sheets: [
        { name: 'Dashboard', rows: 12, used: false },
        { name: 'SD Log', rows: 462, used: true },
      ],
    });
    render(<LiveScan stages={scanStages(a, 1)} reading={false} sheets={a.outcome === 'READY' ? a.sheets : []} />);
    const list = screen.getByRole('list', { name: 'Sheets of the workbook' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'DashboardIgnored · 12 rows',
      'SD LogUsed · 462 rows',
    ]);
  });

  it('shows no sheet list before the answer', () => {
    render(<LiveScan stages={scanStages(undefined, 0)} reading sheets={[{ name: 'SD Log', rows: 1, used: true }]} />);
    expect(screen.queryByRole('list', { name: 'Sheets of the workbook' })).toBeNull();
  });
});

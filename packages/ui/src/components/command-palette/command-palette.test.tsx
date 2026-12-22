import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shortcutLabels, shortcutText } from '../../lib/shortcuts';
import { useShortcut } from '../../lib/use-shortcut';
import { Kbd } from '../kbd/kbd';
import { CommandPalette, type CommandPaletteProps } from './command-palette';
import { buildSections, extractTokens, fuzzyScore, type CommandGroup, type CommandItem, type TokenVocabulary } from './palette-model';

const groups: CommandGroup[] = [
  { id: 'pages', label: 'Jump to', showWhenEmpty: true },
  { id: 'projects', label: 'Projects' },
  { id: 'subs', label: 'Submittals' },
];
const items: CommandItem[] = [
  { id: 'p-dash', group: 'pages', label: 'Dashboard', icon: 'dashboard', shortcut: 'g d' },
  { id: 'p-reg', group: 'pages', label: 'Register', icon: 'register', shortcut: 'g r' },
  {
    id: 'i128',
    group: 'projects',
    label: 'i128',
    detail: 'Palm Court',
    actions: [
      { id: 'register', label: 'Register' },
      { id: 'settings', label: 'Settings' },
    ],
  },
  { id: 's1', group: 'subs', label: 'ARC-0023 Facade mock-up', facets: { project: 'i128', status: 'C' } },
  { id: 's2', group: 'subs', label: 'ARC-0024 Facade anchors', facets: { project: 'i128', status: 'A' } },
  { id: 's3', group: 'subs', label: 'STR-0002 Facade steel', facets: { project: 'i121', status: 'C' } },
];
const vocabulary: TokenVocabulary[] = [
  { kind: 'project', label: 'Project', values: [{ value: 'i128' }, { value: 'i121' }] },
  { kind: 'status', label: 'Status', caseSensitive: true, values: ['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS'].map((value) => ({ value })) },
];

afterEach(() => vi.useRealTimers());

describe('palette model', () => {
  it('scores substrings above subsequences and word starts above inner matches', () => {
    expect(fuzzyScore('reg', 'Register')).toBeGreaterThan(fuzzyScore('rgs', 'Register') ?? 0);
    expect(fuzzyScore('court', 'Palm Court')).toBeGreaterThan(fuzzyScore('ourt', 'Palm Court') ?? 0);
    expect(fuzzyScore('xyz', 'Register')).toBeNull();
  });

  it('turns complete known words into chips: "i128 C facade"', () => {
    const r = extractTokens('i128 C facade', [], vocabulary);
    expect(r.tokens).toEqual([
      { kind: 'project', value: 'i128', label: undefined },
      { kind: 'status', value: 'C', label: undefined },
    ]);
    expect(r.text).toBe('facade');
  });

  it('keeps the word being typed and lower-case status letters as text', () => {
    expect(extractTokens('i128', [], vocabulary).tokens).toHaveLength(0);
    expect(extractTokens('c facade', [], vocabulary).tokens).toHaveLength(0);
  });

  it('filters by chips and text, and shows Recent plus showWhenEmpty groups while empty', () => {
    const chips = extractTokens('i128 C ', [], vocabulary).tokens;
    const found = buildSections(groups, items, 'facade', chips);
    expect(found.flatMap((s) => s.items.map((i) => i.id))).toEqual(['s1']);
    const empty = buildSections(groups, items, '', [], [items[3] as CommandItem]);
    expect(empty.map((s) => s.label)).toEqual(['Recent', 'Jump to']);
  });
});

function Harness(extra: Partial<CommandPaletteProps>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button">Before</button>
      <CommandPalette open={open} onOpenChange={setOpen} groups={groups} items={items} vocabulary={vocabulary} onSelect={() => undefined} {...extra} />
    </>
  );
}

describe('CommandPalette', () => {
  it('opens with Ctrl+K as a dialog with a combobox, and Esc closes it and restores focus', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    screen.getByRole('button', { name: 'Before' }).focus();
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();
    const input = screen.getByRole('combobox');
    expect(input).toHaveFocus();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
  });

  it('moves with the arrows (aria-activedescendant) and selects with Enter', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await user.keyboard('{Control>}k{/Control}');
    const input = screen.getByRole('combobox');
    const first = screen.getByRole('option', { name: /Dashboard/ });
    expect(input).toHaveAttribute('aria-activedescendant', first.id);
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: /Register/ })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ item: expect.objectContaining({ id: 'p-reg' }) }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('makes chips from project codes and status letters, Backspace removes the last chip', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.keyboard('{Control>}k{/Control}');
    await user.type(screen.getByRole('combobox'), 'i128 C facade');
    expect(screen.getByRole('button', { name: 'Remove Project i128' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Status C' })).toBeInTheDocument();
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['ARC-0023 Facade mock-up']);
    await user.clear(screen.getByRole('combobox'));
    await user.keyboard('{Backspace}');
    expect(screen.queryByRole('button', { name: 'Remove Status C' })).toBeNull();
  });

  it('Tab lists the actions of a project and Enter selects one', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await user.keyboard('{Control>}k{/Control}');
    await user.type(screen.getByRole('combobox'), 'palm');
    await user.keyboard('{Tab}');
    expect(screen.getByRole('combobox')).toHaveFocus();
    expect(screen.getByRole('group', { name: 'i128' })).toBeInTheDocument();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ item: expect.objectContaining({ id: 'i128' }), action: expect.objectContaining({ id: 'settings' }) }),
    );
  });

  it('debounces the server search by 120 ms', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    render(<CommandPalette open onOpenChange={() => undefined} groups={groups} items={items} onSelect={() => undefined} onSearch={onSearch} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ARC' } });
    act(() => vi.advanceTimersByTime(100));
    expect(onSearch).not.toHaveBeenCalledWith('ARC', []);
    act(() => vi.advanceTimersByTime(30));
    expect(onSearch).toHaveBeenLastCalledWith('ARC', []);
  });

  it('waits the given searchDelayMs instead', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    render(<CommandPalette open onOpenChange={() => undefined} groups={groups} items={items} onSelect={() => undefined} onSearch={onSearch} searchDelayMs={250} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ARC' } });
    act(() => vi.advanceTimersByTime(200));
    expect(onSearch).not.toHaveBeenCalledWith('ARC', []);
    act(() => vi.advanceTimersByTime(60));
    expect(onSearch).toHaveBeenLastCalledWith('ARC', []);
  });
});

function ShortcutHarness({ onGo, onSlash }: { onGo: () => void; onSlash: () => void }) {
  useShortcut('g d', onGo);
  useShortcut('/', onSlash);
  return <input aria-label="Search" />;
}

describe('useShortcut and Kbd', () => {
  it('runs g-key sequences, ignores keys typed in a field', async () => {
    const user = userEvent.setup();
    const onGo = vi.fn();
    const onSlash = vi.fn();
    render(<ShortcutHarness onGo={onGo} onSlash={onSlash} />);
    await user.keyboard('gd');
    expect(onGo).toHaveBeenCalledTimes(1);
    await user.keyboard('/');
    expect(onSlash).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('textbox', { name: 'Search' }));
    await user.keyboard('gd/');
    expect(onGo).toHaveBeenCalledTimes(1);
    expect(onSlash).toHaveBeenCalledTimes(1);
  });

  it('draws a leading visual (a project thumbnail) in place of the icon', () => {
    const withThumb: CommandItem[] = [
      { id: 'p', group: 'pages', label: 'Dashboard', icon: 'dashboard', leading: <span data-testid="thumb" /> },
    ];
    render(<CommandPalette open onOpenChange={() => undefined} groups={groups} items={withThumb} onSelect={() => undefined} />);
    const row = screen.getByTestId('thumb').closest('.ui-palette-row');
    expect(row?.firstElementChild?.tagName).toBe('SPAN');
    expect(row?.firstElementChild).toContainElement(screen.getByTestId('thumb'));
  });

  it('labels Ctrl on Windows and the Command sign on macOS', () => {
    expect(shortcutLabels('mod+k')).toEqual([['Ctrl', 'K']]);
    expect(shortcutLabels('mod+k', true)).toEqual([['⌘', 'K']]);
    expect(shortcutText('g d')).toBe('G then D');
    render(<Kbd shortcut="mod+k" />);
    expect(screen.getByText('Ctrl+K')).toHaveClass('sr-only');
  });
});

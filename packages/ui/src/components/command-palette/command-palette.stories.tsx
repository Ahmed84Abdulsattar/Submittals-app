import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../button/button';
import { Kbd } from '../kbd/kbd';
import { StatusChip } from '../status-chip/status-chip';
import { CommandPalette } from './command-palette';
import type { CommandGroup, CommandItem, TokenVocabulary } from './palette-model';

const meta = { title: 'v4/Command palette', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const groups: CommandGroup[] = [
  { id: 'pages', label: 'Jump to', showWhenEmpty: true },
  { id: 'projects', label: 'Projects' },
  { id: 'subs', label: 'Submittals' },
  { id: 'actions', label: 'Actions', showWhenEmpty: true },
];

const sub = (id: string, ref: string, title: string, project: string, status: string): CommandItem => ({
  id,
  group: 'subs',
  label: ref,
  detail: title,
  facets: { project, status },
  trailing: (
    <>
      <StatusChip code={status} size="sm" />
      <span className="text-caption text-fg-muted">{project}</span>
    </>
  ),
});

const items: CommandItem[] = [
  { id: 'dash', group: 'pages', label: 'Dashboard', icon: 'dashboard', shortcut: 'g d' },
  { id: 'reg', group: 'pages', label: 'Register', icon: 'register', shortcut: 'g r' },
  { id: 'prog', group: 'pages', label: 'Progress', icon: 'progress', shortcut: 'g p' },
  { id: 'files', group: 'pages', label: 'Files', icon: 'layers', shortcut: 'g f' },
  {
    id: 'i128',
    group: 'projects',
    label: 'i128',
    detail: 'Palm Court',
    actions: [
      { id: 'register', label: 'Register', icon: 'register' },
      { id: 'progress', label: 'Progress', icon: 'progress' },
      { id: 'settings', label: 'Settings', icon: 'pencil' },
    ],
  },
  sub('s1', 'ARC-0023', 'Facade mock-up', 'i128', 'C'),
  sub('s2', 'ARC-0024', 'Facade anchors', 'i128', 'A'),
  sub('s3', 'STR-0002', 'Facade steel', 'i121', 'UR'),
  { id: 'upload', group: 'actions', label: 'Upload Excel', icon: 'import' },
  { id: 'theme', group: 'actions', label: 'Switch theme', icon: 'theme' },
];

const vocabulary: TokenVocabulary[] = [
  { kind: 'project', label: 'Project', values: [{ value: 'i128' }, { value: 'i121' }] },
  { kind: 'status', label: 'Status', caseSensitive: true, values: ['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS'].map((value) => ({ value })) },
];

/** Ctrl/⌘ K opens it. Try "i128 C facade", Tab on a project, Backspace on an empty input. */
export const Palette: Story = {
  render: function Render() {
    const [open, setOpen] = useState(false);
    const [last, setLast] = useState('');
    return (
      <div className="flex flex-col items-start gap-3">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Search <Kbd shortcut="mod+k" />
        </Button>
        <p className="text-sm text-fg-muted">Selected: {last || 'nothing yet'}</p>
        <CommandPalette
          open={open}
          onOpenChange={setOpen}
          groups={groups}
          items={items}
          recent={[items[5] as CommandItem, items[4] as CommandItem]}
          vocabulary={vocabulary}
          onSelect={({ item, action, tokens }) =>
            setLast([item.label, action?.label, ...tokens.map((t) => t.value)].filter(Boolean).join(' · '))
          }
        />
      </div>
    );
  },
};

'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CommandPalette, useShortcut, type CommandItem, type CommandSelection } from '@innovo/ui';
import { useCan, useLogout } from '../../session';
import { ADMIN_NAV_ITEMS, NAV_ITEMS, navLabel } from '../nav-items';
import { useNavigate } from '../route-transition';
import { goToBindings, type GoToBinding } from './go-to';
import { commandMessages as m } from './messages';
import { UPLOAD_HREF, projectActionHref } from './palette-items';
import { ShortcutSheet } from './shortcut-sheet';
import { usePaletteEntries } from './use-palette-entries';

const RECENT_LIMIT = 5;

interface CommandCenterApi {
  openPalette: () => void;
}

const CommandCenterContext = createContext<CommandCenterApi | null>(null);

/** Opens the palette from anywhere in the shell (the phone bar's search button). No-op outside the provider. */
export function useCommandCenter(): CommandCenterApi {
  return useContext(CommandCenterContext) ?? { openPalette: () => undefined };
}

/** One `g <letter>` shortcut per visible page (v4 §14.5); listed in the `?` sheet under "Go to". */
function GoToShortcut({ binding, go }: { binding: GoToBinding; go: (href: string) => void }) {
  useShortcut(`g ${binding.key}`, () => go(binding.item.href), {
    description: navLabel(binding.item),
    group: m.sheet.goTo,
  });
  return null;
}

interface SelectOptions {
  close: () => void;
  openSheet: () => void;
  remember: (item: CommandItem) => void;
}

function usePaletteSelect(entries: ReturnType<typeof usePaletteEntries>, { close, openSheet, remember }: SelectOptions) {
  const navigate = useNavigate();
  const logout = useLogout();
  return ({ item, action }: CommandSelection) => {
    close();
    const target = entries.targets.get(item.id);
    if (!target) return;
    if ('action' in target) {
      if (target.action === 'sign-out') logout.mutate();
      else if (target.action === 'shortcuts') openSheet();
      else void navigate(UPLOAD_HREF);
      return;
    }
    remember(item);
    const project = action ? entries.projects.find((p) => `project:${p.id}` === item.id) : undefined;
    const href = project && action ? projectActionHref(project, action.id) : null;
    void navigate(href ?? target.href);
  };
}

/** The `g` bindings for the pages this user sees (Users, Files and Projects for admins). */
function GoToShortcuts() {
  const navigate = useNavigate();
  const admin = useCan('users:manage');
  const bindings = goToBindings(admin ? [...NAV_ITEMS, ...ADMIN_NAV_ITEMS] : NAV_ITEMS);
  return bindings.map((b) => <GoToShortcut key={b.key} binding={b} go={(href) => void navigate(href)} />);
}

function Palette({ open, setOpen, openSheet }: { open: boolean; setOpen: (open: boolean) => void; openSheet: () => void }) {
  const [recent, setRecent] = useState<readonly CommandItem[]>([]);
  const entries = usePaletteEntries(open);
  const remember = useCallback(
    (item: CommandItem) => setRecent((r) => [item, ...r.filter((x) => x.id !== item.id)].slice(0, RECENT_LIMIT)),
    [],
  );
  const select = usePaletteSelect(entries, { close: () => setOpen(false), openSheet, remember });
  return (
    <CommandPalette
      open={open}
      onOpenChange={setOpen}
      groups={entries.groups}
      items={entries.items}
      recent={recent}
      vocabulary={entries.vocabulary}
      onSelect={select}
      onSearch={entries.onSearch}
      loading={entries.loading}
      label={m.title}
      placeholder={m.placeholder}
      emptyText={m.empty}
      recentLabel={m.recent}
      loadingText={m.searching}
    />
  );
}

/**
 * Command palette and keyboard shortcuts of the shell (v4 §14.5): Ctrl/⌘ K opens the palette (ui `CommandPalette`,
 * data from the existing list endpoints), `g` then a letter jumps to a page, `?` lists every shortcut registered now.
 */
export function CommandCenter({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  useShortcut('?', () => setSheet((s) => !s), { enabled, description: m.sheet.sheet, group: m.sheet.general });
  const api = useMemo(() => ({ openPalette: () => setOpen(true) }), []);
  return (
    <CommandCenterContext.Provider value={api}>
      {children}
      {enabled && <GoToShortcuts />}
      {enabled && <Palette open={open} setOpen={setOpen} openSheet={() => setSheet(true)} />}
      <ShortcutSheet open={sheet} onClose={() => setSheet(false)} />
    </CommandCenterContext.Provider>
  );
}

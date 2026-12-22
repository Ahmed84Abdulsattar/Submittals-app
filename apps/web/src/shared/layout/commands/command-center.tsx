'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CommandPalette, useShortcut, useToast, type CommandItem, type CommandSelection } from '@innovo/ui';
import { useLogout } from '../../session';
import { navLabel } from '../nav-items';
import { useNavItems } from '../use-nav-items';
import { useNavigate } from '../route-transition';
import { goToBindings, type GoToBinding } from './go-to';
import { commandMessages as m } from './messages';
import { UPLOAD_HREF, projectActionHref } from './palette-items';
import { ShortcutSheet } from './shortcut-sheet';
import { usePaletteEntries } from './use-palette-entries';

const RECENT_LIMIT = 5;
const SEARCH_DELAY_MS = 250;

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

/** The palette closes on the choice, so the sign-out says itself what is happening, and what went wrong. */
function useSignOut() {
  const logout = useLogout();
  const toast = useToast();
  return () => {
    toast.show({ tone: 'info', title: m.signingOut });
    logout.mutate(undefined, { onError: () => toast.show({ tone: 'error', title: m.signOutFailed }) });
  };
}

function usePaletteSelect(entries: ReturnType<typeof usePaletteEntries>, { close, openSheet, remember }: SelectOptions) {
  const navigate = useNavigate();
  const signOut = useSignOut();
  return ({ item, action }: CommandSelection) => {
    close();
    const target = entries.targets.get(item.id);
    if (!target) return;
    if ('action' in target) {
      if (target.action === 'sign-out') signOut();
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

/** The `g` bindings for the pages this user sees. */
function GoToShortcuts() {
  const navigate = useNavigate();
  const bindings = goToBindings(useNavItems());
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
      // The server search runs three list queries (one per log): it waits for a short pause in the typing.
      searchDelayMs={SEARCH_DELAY_MS}
      loading={entries.loading}
      label={m.title}
      placeholder={m.placeholder}
      emptyText={entries.emptyText}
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

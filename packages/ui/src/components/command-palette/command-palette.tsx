import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../icons/icon';
import { useFocusTrap } from '../../lib/use-focus-trap';
import { useShortcut } from '../../lib/use-shortcut';
import { Kbd } from '../kbd/kbd';
import { usePresence } from '../overlay/dialog-motion';
import { optionId, PaletteList } from './palette-list';
import type { CommandGroup, CommandItem, CommandSelection, CommandToken, TokenVocabulary } from './palette-model';
import { usePaletteState } from './use-palette-state';

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sections in display order: Jump to, Projects, Submittals, Files, Actions. */
  groups: readonly CommandGroup[];
  items: readonly CommandItem[];
  /** Listed while the input is empty (the last 5 opened). */
  recent?: readonly CommandItem[];
  /** Project codes and status letters that become chips ("i128 C facade"). */
  vocabulary?: readonly TokenVocabulary[];
  /** Enter or click on a row (or one of its Tab actions). The palette closes itself afterwards. */
  onSelect: (selection: CommandSelection) => void;
  /** Debounced text + chips for server search (submittal refs); results come back through `items`. */
  onSearch?: (query: string, tokens: readonly CommandToken[]) => void;
  /** Pause in the typing before onSearch runs (default 120 ms). */
  searchDelayMs?: number;
  /** A server search is running: the listbox is busy and a quiet line says so. */
  loading?: boolean;
  /** Global toggle shortcut. Default "mod+k"; false = the caller registers its own. */
  shortcut?: string | false;
  label?: string;
  placeholder?: string;
  emptyText?: string;
  recentLabel?: string;
  loadingText?: string;
}

const EXIT_MS = 120;

function TokenChip({ token, kindLabel, onRemove }: { token: CommandToken; kindLabel: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-sm border border-line bg-subtle ps-2.5 pe-1 text-caption font-semibold">
      {token.label ?? token.value}
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Remove ${kindLabel} ${token.label ?? token.value}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onRemove}
        className="ui-focus ui-pop inline-grid size-5 cursor-pointer place-items-center rounded-sm hover:bg-hover"
      >
        <Icon name="x" size={12} />
      </button>
    </span>
  );
}

function Footer() {
  return (
    <div aria-hidden="true" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-hair px-4 py-2 text-overline text-fg-muted">
      <span className="inline-flex items-center gap-1.5"><Kbd shortcut="Up" /><Kbd shortcut="Down" /> move</span>
      <span className="inline-flex items-center gap-1.5"><Kbd shortcut="Enter" /> open</span>
      <span className="inline-flex items-center gap-1.5"><Kbd shortcut="Tab" /> more</span>
      <span className="inline-flex items-center gap-1.5"><Kbd shortcut="Esc" /> close</span>
    </div>
  );
}

type BodyProps = CommandPaletteProps & { leaving: boolean; close: () => void };

function PaletteInput({ base, state, props }: { base: string; state: ReturnType<typeof usePaletteState>; props: BodyProps }) {
  const kinds = new Map((props.vocabulary ?? []).map((v) => [v.kind, v.label]));
  return (
    <div className="ui-palette-input flex flex-wrap items-center gap-2 border-b border-hair px-4 py-2">
      <Icon name="search" size={20} className="shrink-0 text-fg-muted" />
      {state.drill && (
        <span className="inline-flex h-7 shrink-0 items-center rounded-sm bg-selected px-2.5 text-caption font-semibold">{state.drill.label}</span>
      )}
      {state.tokens.map((t) => (
        <TokenChip key={`${t.kind}:${t.value}`} token={t} kindLabel={kinds.get(t.kind) ?? t.kind} onRemove={() => state.removeToken(t)} />
      ))}
      <input
        role="combobox"
        aria-expanded="true"
        aria-controls={`${base}-list`}
        aria-autocomplete="list"
        aria-activedescendant={state.active ? optionId(base, state.active.id) : undefined}
        aria-label={props.label ?? 'Command palette'}
        autoComplete="off"
        spellCheck={false}
        value={state.query}
        placeholder={state.drill ? undefined : (props.placeholder ?? 'Search pages, projects, submittals and files')}
        onChange={(e) => state.changeQuery(e.target.value)}
        onKeyDown={state.onKeyDown}
        className="min-w-32 flex-1 bg-transparent py-2 text-base text-fg outline-none placeholder:text-fg-muted"
      />
    </div>
  );
}

/** Mounted per opening, so the query, chips and active row start fresh each time. */
function PaletteBody(props: BodyProps) {
  const base = useId();
  const panel = useRef<HTMLDivElement>(null);
  const state = usePaletteState({ ...props, close: props.close });
  useFocusTrap(panel, !props.leaving, props.close);
  const count = state.sections.reduce((n, s) => n + s.items.length, 0);
  useEffect(() => {
    if (state.active) document.getElementById(optionId(base, state.active.id))?.scrollIntoView?.({ block: 'nearest' });
  }, [base, state.active]);
  return (
    <div ref={panel} role="dialog" aria-modal="true" aria-label={props.label ?? 'Command palette'} data-leaving={props.leaving || undefined} className="ui-palette glass-overlay flex flex-col overflow-hidden rounded-card text-fg shadow-overlay">
      <PaletteInput base={base} state={state} props={props} />
      <PaletteList base={base} sections={state.sections} activeId={state.active?.id ?? null} onActivate={state.setActiveId} onChoose={state.choose} busy={props.loading} label={props.label ?? 'Command palette'} />
      {count === 0 && !props.loading && <p className="px-5 pb-5 pt-2 text-sm text-fg-muted">{props.emptyText ?? 'Nothing matches'}</p>}
      {props.loading && <p className="px-5 pb-3 text-caption text-fg-muted">{props.loadingText ?? 'Searching submittals'}</p>}
      <p role="status" className="sr-only">{props.loading ? '' : `${count} results`}</p>
      <Footer />
    </div>
  );
}

/**
 * Command palette (v2-direction section 14.5), presentational and provider-agnostic: the caller passes groups, items,
 * the token vocabulary and `onSelect`; server results arrive through `items`. Ctrl/⌘ K toggles it (unless
 * `shortcut={false}`). Dialog with a combobox input and a grouped listbox: arrows move one sliding highlight, Enter
 * opens, Tab lists an item's actions, Backspace on an empty input removes the last chip, Esc closes and gives the
 * focus back.
 */
export function CommandPalette(props: CommandPaletteProps) {
  const { open, onOpenChange, shortcut = 'mod+k' } = props;
  const { mounted, leaving } = usePresence(open, EXIT_MS);
  useShortcut(shortcut || 'mod+k', () => onOpenChange(!open), { enabled: shortcut !== false, description: 'Command palette', group: 'General' });
  if (!mounted || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-60" role="presentation">
      <div aria-hidden="true" data-leaving={leaving || undefined} className="ui-scrim" onMouseDown={() => onOpenChange(false)} />
      <PaletteBody {...props} leaving={leaving} close={() => onOpenChange(false)} />
    </div>,
    document.body,
  );
}

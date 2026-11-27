'use client';

import { Input } from '@innovo/ui';
import { useEffect, useRef, useState } from 'react';
import { filterMessages as text } from './messages';

const SEARCH_DELAY_MS = 300;

/** True when a key press belongs to a field the user is typing in (shortcuts must not steal it). */
function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * `/` focuses the page search (docs/design/v2-direction.md 14.5). The field also carries `data-page-search`, so the
 * shell's global shortcut finds it; the first handler marks the event handled, so focus moves once.
 */
function useSlashFocus(input: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target)) return;
      if (!input.current) return;
      e.preventDefault();
      input.current.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [input]);
}

export interface SearchFieldProps {
  /** The search text the URL holds (trimmed); the field follows it, e.g. after "Clear filters". */
  value: string;
  /** Called 300 ms after typing stops, with the trimmed text or undefined when empty. */
  onSearch: (q: string | undefined) => void;
  label?: string;
  placeholder?: string;
}

/**
 * The inline search of a toolbar row: takes the free width of the row (flex 1, at least 12 rem), a `/` hint at its end,
 * debounced.
 * Below 640 px it is a full-width row of its own.
 */
export function SearchField({ value, onSearch, label = text.search, placeholder = text.searchPlaceholder }: SearchFieldProps) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  useSlashFocus(input);
  // Follow the URL (e.g. "Clear filters"), but keep what the user is typing when it already matches.
  if (seen !== value) {
    setSeen(value);
    if (draft.trim() !== value) setDraft(value);
  }
  useEffect(() => {
    if (draft.trim() === value) return;
    const timer = setTimeout(() => onSearch(draft.trim() || undefined), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, value, onSearch]);
  return (
    // 12 rem floor: the placeholder stays readable ("Search ref. or title" was cut to "Searc…" at 10 rem); a row
    // without that room moves the search (with Filters) to the next line (audit 2026-11-23, second pass).
    <div data-search-field="" className="relative min-w-48 flex-1 basis-48 max-sm:basis-full">
      <Input
        ref={input}
        data-page-search=""
        label={label}
        type="search"
        icon="search"
        placeholder={placeholder}
        value={draft}
        aria-keyshortcuts="/"
        className="pe-10"
        onChange={(e) => setDraft(e.target.value)}
      />
      {draft === '' && (
        <kbd
          aria-hidden="true"
          title={text.searchShortcut}
          className="pointer-events-none absolute inset-e-3 bottom-[11px] inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-md border border-field-edge px-1.5 font-sans text-xs font-medium text-fg-muted"
        >
          /
        </kbd>
      )}
    </div>
  );
}

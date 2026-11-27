import type { ReactNode } from 'react';

const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The search term marked in a text (v4 14.3 Lessons): a 2 px aqua underline, no fill, so the text keeps its colour.
 * The match is case-insensitive and literal (the API's search decides what matches; this only shows where).
 */
export function highlight(text: string, query: string): ReactNode {
  const term = query.trim();
  if (term === '') return text;
  const parts = text.split(new RegExp(`(${escape(term)})`, 'gi'));
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark
        key={i}
        className="bg-transparent text-inherit underline decoration-aqua decoration-2 underline-offset-[3px]"
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

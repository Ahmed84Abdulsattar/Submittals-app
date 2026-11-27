import { StatusChip } from '@innovo/ui';
import type { CSSProperties } from 'react';
import { formatDate } from '../lib/labels';
import type { RibbonItem } from '../lib/ribbon';
import { registerMessages } from '../messages';
import { RowMarkers } from './row-markers';

const text = registerMessages.ribbon;

/** Each joining line draws left to right after the one before it (240 ms, 80 ms apart); reduced motion: drawn at once. */
function drawStyle(index: number): CSSProperties {
  return {
    transformOrigin: 'left center',
    animation: 'ui-grow-x 240ms var(--ease-out-expo) backwards',
    animationDelay: `${index * 80}ms`,
  };
}

/** The status chip of a revision; the latest is ringed. */
function NodeChip({ item }: { item: RibbonItem }) {
  if (item.code === '-') return <span className="size-7 rounded-full border border-dashed border-line" aria-hidden="true" />;
  return (
    <span className={item.latest ? 'rounded-full p-0.5 ring-1 ring-fg' : 'p-0.5'}>
      <StatusChip code={item.code} description={item.label} size="md" />
    </span>
  );
}

interface RibbonProps {
  items: readonly RibbonItem[];
  /** The revision open in the drawer, if any. */
  currentId?: string | null;
  onSelect: (id: string) => void;
  label: string;
}

/**
 * One line under a register row: `R0 ● C 21 d ── R1 ● B 9 d`, chips joined by a 1 px line that draws left to right,
 * the latest chip ringed. Each revision is a button that opens it in the drawer.
 */
export function RevisionRibbon({ items, currentId = null, onSelect, label }: RibbonProps) {
  return (
    <ol aria-label={label} className="m-0 flex list-none flex-wrap items-center gap-y-2 p-0">
      {items.map((item, index) => (
        <li key={item.id} className="flex items-center">
          {index > 0 && <span aria-hidden="true" className="ui-motion mx-2 h-px w-8 bg-fg-muted" style={drawStyle(index - 1)} />}
          <button
            type="button"
            aria-current={item.id === currentId ? 'true' : undefined}
            aria-label={text.node(item.rev, item.code, item.label, item.days, item.latest)}
            onClick={() => onSelect(item.id)}
            className="ui-focus ui-press inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-2 hover:bg-hover"
          >
            {/* Spaces between the parts: the visible text reads "R0 C 21 d", which the name starts with (WCAG 2.5.3). */}
            <span className="text-[11px] font-semibold text-fg-muted">{text.rev(item.rev)}</span>{' '}
            <NodeChip item={item} />
            {item.days !== null && <> <span className="text-xs text-fg-muted">{text.days(item.days)}</span></>}
          </button>
        </li>
      ))}
    </ol>
  );
}

/** One revision in the vertical ribbon of the Revisions tab: chip, then dates and the response reference. */
function VerticalNode({ item, current, onSelect }: { item: RibbonItem; current: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      type="button"
      aria-current={current ? 'true' : undefined}
      onClick={() => onSelect(item.id)}
      className="ui-focus ui-press flex min-h-11 w-full cursor-pointer items-start gap-3 rounded-xl p-2 text-start text-sm hover:bg-hover aria-[current=true]:bg-selected"
    >
      <NodeChip item={item} />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{text.revisionName(item.rev)}</span>
          <span className="text-fg-muted">{item.label}</span>
          <RowMarkers submittal={item.submittal} showLatest />
        </span>
        <span className="text-xs text-fg-muted">
          {text.dates(formatDate(item.submitted), formatDate(item.returned), item.days)}
          {item.responseRef && ` · ${text.responseRef(item.responseRef)}`}
        </span>
      </span>
    </button>
  );
}

/** The Revisions tab: the same ribbon, vertical, oldest first, the line between nodes drawing downwards. */
export function VerticalRibbon({ items, currentId = null, onSelect, label }: RibbonProps) {
  return (
    <ol aria-label={label} className="m-0 flex list-none flex-col p-0">
      {items.map((item, index) => (
        <li key={item.id} className="flex flex-col">
          {index > 0 && (
            <span
              aria-hidden="true"
              className="ui-motion ms-[1.4rem] h-3 w-px bg-fg-muted"
              style={{ transformOrigin: 'top center', animation: 'ui-grow-y 240ms var(--ease-out-expo) backwards', animationDelay: `${(index - 1) * 80}ms` }}
            />
          )}
          <VerticalNode item={item} current={item.id === currentId} onSelect={onSelect} />
        </li>
      ))}
    </ol>
  );
}

import type { CSSProperties } from 'react';
import { Icon } from '@innovo/ui';
import type { WorkbookSheet } from '@innovo/contracts';
import type { ScanStage, StageState } from '../lib/scan';
import { scanMessages as m } from '../scan-messages';
import { FlipValue } from './flip-value';

/** Waiting = an outlined dot, active = a filled primary dot, done = a check. */
function StageMark({ state }: { state: StageState }) {
  if (state === 'done') return <Icon name="check" size={16} className="shrink-0 text-fg" />;
  return (
    <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">
      <span
        data-state={state}
        className="size-2 rounded-full border border-fg-muted data-[state=active]:border-primary data-[state=active]:bg-primary"
      />
    </span>
  );
}

interface LiveScanProps {
  stages: readonly ScanStage[];
  /** The importer is still reading (no answer yet): the scan line travels and the status is announced. */
  reading: boolean;
  /** D39: the workbook's sheets as the importer saw them, listed under the workbook stage once it is done. */
  sheets?: readonly WorkbookSheet[];
}

/** Each sheet resolves to "Used · 462 rows" or "Ignored · 12 rows", 60 ms apart (scan-row stagger). */
function SheetList({ sheets }: { sheets: readonly WorkbookSheet[] }) {
  return (
    <ol aria-label={m.sheetList} className="divide-y divide-hair border-t border-hair">
      {sheets.map((sheet, i) => (
        <li key={sheet.name} style={{ '--scan-i': i } as CSSProperties} className="scan-row flex min-h-9 items-center justify-between gap-3 py-1.5 ps-10 pe-4 text-xs">
          <span className="truncate">{sheet.name}</span>
          <span className={sheet.used ? 'font-medium' : 'text-fg-muted'}>{m.sheetValue(sheet.used, sheet.rows)}</span>
        </li>
      ))}
    </ol>
  );
}

function StageRow({ stage, index }: { stage: ScanStage; index: number }) {
  return (
    <div
      data-state={stage.state}
      style={{ '--scan-i': index } as CSSProperties}
      className="scan-row flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm data-[state=waiting]:text-fg-muted"
    >
      <span className="flex min-w-0 items-center gap-2">
        <StageMark state={stage.state} />
        <span className="truncate">{stage.label}</span>
      </span>
      <span className="min-w-0 text-end font-medium">
        <FlipValue value={stage.value} placeholder={stage.state === 'active' ? m.pending : '…'} />
      </span>
    </div>
  );
}

/**
 * The live scan (v4 §14.3): the importer's stages as rows (opacity + 4 px rise, 60 ms apart) while a 1 px primary
 * line (aqua on dark) travels down the list; each stage resolves to what it found, flipping in. No scan line under reduced motion or on
 * a low-performance device. The list is a status region: screen readers hear "Reading your file…" once.
 */
export function LiveScan({ stages, reading, sheets }: LiveScanProps) {
  return (
    <section aria-label={m.label} className="relative overflow-clip rounded-[14px] border border-hair">
      {reading && (
        <p role="status" className="sr-only">
          {m.reading}
        </p>
      )}
      <ol className="divide-y divide-hair">
        {stages.map((stage, i) => (
          <li key={stage.id}>
            <StageRow stage={stage} index={i} />
            {stage.id === 'workbook' && stage.state === 'done' && sheets && sheets.length > 0 && <SheetList sheets={sheets} />}
          </li>
        ))}
      </ol>
      {reading && <span aria-hidden="true" data-testid="scan-line" className="scan-line" />}
    </section>
  );
}

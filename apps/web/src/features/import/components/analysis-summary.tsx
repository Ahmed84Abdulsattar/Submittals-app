'use client';

import { useState } from 'react';
import type { AnalysisReady } from '@innovo/contracts';
import { Button, Figure, Icon } from '@innovo/ui';
import { flowMessages } from '../flow-messages';
import { fileWarningLabels } from '../lib/code-labels';
import { scanMessages } from '../scan-messages';
import { blockedReason, checkDraft, importLabel, olderFile, serverBlock, type Draft } from '../lib/analysis';
import type { FixTarget } from '../lib/refusal';
import { DetectedFields } from './detected-fields';
import { OlderFileNotice } from './older-file-notice';
import { ReviewList, SkippedList } from './skipped-list';

const m = flowMessages.summary;
const sm = scanMessages.manifest;

/** To add · To change · To remove at 28 / 600, rolling from 0 (zeros muted), then one muted line of what else was read. */
function Numbers({ analysis }: { analysis: AnalysisReady }) {
  const c = analysis.counts;
  const items: [string, number][] = [
    [sm.toAdd, c.new],
    [sm.toChange, c.changed],
    [sm.toRemove, c.removed],
  ];
  const extra = [
    sm.unchanged(c.unchanged),
    ...(c.mepExcluded > 0 ? [sm.mep(c.mepExcluded)] : []),
    ...(c.warnings > 0 ? [sm.warnings(c.warnings)] : []),
  ];
  return (
    <section aria-label={sm.numbers} className="space-y-2">
      <dl className="grid grid-cols-3 gap-4">
        {items.map(([label, n]) => (
          <div key={label} className="flex min-w-0 flex-col-reverse gap-0.5">
            <dt className="text-xs text-fg-muted">{label}</dt>
            <dd className="text-[28px] font-semibold leading-none">
              <Figure value={n} format="count" animate="roll" mutedZero />
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-fg-muted">{extra.join(' · ')}</p>
    </section>
  );
}

/** De-duplicated short items, each with an info icon. */
function FileWarnings({ analysis }: { analysis: AnalysisReady }) {
  const seen = new Map(analysis.fileWarnings.map((w) => [`${w.code}-${w.message}`, w]));
  if (seen.size === 0) return null;
  return (
    <section aria-label={sm.fileWarnings} className="space-y-1">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">{sm.fileWarnings}</h3>
      <ul className="space-y-1 text-sm">
        {[...seen].map(([key, w]) => (
          <li key={key} className="flex items-start gap-2">
            <Icon name="info" size={16} className="mt-0.5 shrink-0 text-fg-muted" />
            <span className="[overflow-wrap:anywhere]">
              <span className="font-medium">{fileWarningLabels[w.code]}</span> · {w.message}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The server's block (archived project, log switched to the unified file): the sentence and what to do, before Import. */
function BlockWarning({ text }: { text: string }) {
  return (
    <section
      role="alert"
      aria-label={flowMessages.blockedTitle}
      className="space-y-1 rounded-lg border border-review bg-review-tint p-3 text-sm"
    >
      <p className="flex items-center gap-2 font-semibold">
        <Icon name="alert" size={16} />
        {flowMessages.blockedTitle}
      </p>
      <p className="[overflow-wrap:anywhere]">{text}</p>
    </section>
  );
}

/** Why Import is off (the server's block as a card, a permission as a line) and a failed start. */
function Notices({
  blocked,
  fromServer,
  failed,
}: {
  blocked: string | null;
  fromServer: boolean;
  failed: boolean;
}) {
  return (
    <>
      {blocked !== null && fromServer && <BlockWarning text={blocked} />}
      {blocked !== null && !fromServer && (
        <p role="alert" className="text-sm font-medium">
          {blocked}
        </p>
      )}
      {failed && (
        <p role="alert" className="text-sm font-medium">
          {flowMessages.failed}
        </p>
      )}
    </>
  );
}

/** What the file holds: the numbers, rows held for review and skipped rows (disclosures), file warnings. */
function FileFacts({ analysis }: { analysis: AnalysisReady }) {
  return (
    <>
      <Numbers analysis={analysis} />
      <ReviewList rows={analysis.reviewRows} total={analysis.counts.toReview} />
      <SkippedList rows={analysis.skippedRows} total={analysis.counts.skipped} />
      <FileWarnings analysis={analysis} />
    </>
  );
}

interface ActionsProps {
  label: string;
  busy: boolean;
  disabled: boolean;
  onImport: () => void;
  onCancel: () => void;
}

/** The one primary action and Cancel. */
function Actions({ label, busy, disabled, onImport, onCancel }: ActionsProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button loading={busy} disabled={disabled || busy} onClick={onImport}>
        {label}
      </Button>
      <Button variant="tertiary" icon="x" disabled={busy} onClick={onCancel}>
        {flowMessages.cancel}
      </Button>
    </div>
  );
}

interface SummaryProps {
  analysis: AnalysisReady;
  draft: Draft;
  onDraft: (draft: Draft) => void;
  busy: boolean;
  failed: boolean;
  onImport: () => void;
  onCancel: () => void;
  /** After "Change and try again": the editor to open at once. */
  openEditor?: FixTarget | null;
}

/**
 * The manifest (v4 §14.3): the result of reading the file (this IS the dry run): the detected strip, the numbers,
 * the rows held and skipped, file warnings, and the one primary action ("Import n submittals"); Cancel is tertiary.
 */
export function AnalysisSummary({
  analysis,
  draft,
  onDraft,
  busy,
  failed,
  onImport,
  onCancel,
  openEditor = null,
}: SummaryProps) {
  const [tried, setTried] = useState(false);
  const server = serverBlock(analysis, draft);
  const blocked = blockedReason(analysis, draft);
  const older = blocked === null ? olderFile(analysis, draft) : null;
  const invalid = Object.keys(checkDraft(analysis, draft)).length > 0;
  const go = () => {
    setTried(true);
    if (!invalid) onImport();
  };
  return (
    <section aria-label={m.title} className="space-y-4">
      <DetectedFields analysis={analysis} draft={draft} onChange={onDraft} showErrors={tried} openEditor={openEditor} />
      <FileFacts analysis={analysis} />
      {older !== null && <OlderFileNotice older={older} />}
      <Notices blocked={blocked} fromServer={server !== null} failed={failed} />
      <Actions
        label={older === null ? importLabel(analysis.counts.rows) : flowMessages.older.use}
        busy={busy}
        disabled={blocked !== null}
        onImport={go}
        onCancel={onCancel}
      />
    </section>
  );
}

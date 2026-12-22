'use client';

import { useRef, useState } from 'react';
import type { ImportMapping, SyncRun, UploadAnalysis } from '@innovo/contracts';
import { Modal } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import { flowMessages } from '../flow-messages';
import { useAnalyseUpload, useCommitImport } from '../hooks/use-import-flow';
import { useScanReveal } from '../hooks/use-scan-reveal';
import { blockedReason, checkDraft, commitInput, draftOf, importLabel, projectEditable, type Draft } from '../lib/analysis';
import { reachable, refusalOfAnalysis, refusalOfError, type FixTarget } from '../lib/refusal';
import { rowsRead, scanStages } from '../lib/scan';
import { scanMessages } from '../scan-messages';
import { refusalMessages } from '../refusal-messages';
import { AnalysisSummary } from './analysis-summary';
import { DetectedFields } from './detected-fields';
import { DropZone } from './drop-zone';
import { ImportDone, type ImportedPath } from './import-done';
import { LegacyMapping } from './legacy-mapping';
import { LiveScan } from './live-scan';
import { RefusalCard } from './refusal-card';

const m = flowMessages;

type Ready = Exclude<UploadAnalysis, { outcome: 'REFUSED' }>;

function useImportFlow(onImported: (run: SyncRun) => void) {
  const analyse = useAnalyseUpload();
  const commit = useCommitImport();
  const latest = useRef<File | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [done, setDone] = useState<SyncRun | null>(null);
  const [fix, setFix] = useState<FixTarget | null>(null);

  const reset = () => {
    latest.current = null;
    analyse.reset();
    commit.reset();
    setFile(null);
    setDraft(null);
    setDone(null);
    setFix(null);
  };
  /** "Change and try again": back to the summary of the same upload, with the editor of what was wrong open. */
  const retry = (target: FixTarget) => {
    commit.reset();
    setDone(null);
    setFix(target);
  };
  const pick = (next: File) => {
    reset();
    latest.current = next;
    setFile(next);
    analyse.mutate(next, {
      onSuccess: (a) => {
        if (latest.current === next && a.outcome !== 'REFUSED') setDraft(draftOf(a));
      },
    });
  };
  const imported = (run: SyncRun) => {
    setDone(run);
    onImported(run);
  };
  const send = (a: Ready, mapping?: ImportMapping) =>
    draft !== null && commit.mutate({ uploadId: a.uploadId, input: commitInput(a, draft, mapping) }, { onSuccess: imported });
  return { analyse, commit, file, draft, setDraft, done, fix, reset, retry, pick, send };
}

type Flow = ReturnType<typeof useImportFlow>;

function MappingStep({ a, draft, f }: { a: Extract<Ready, { outcome: 'MAPPING_REQUIRED' }>; draft: Draft; f: Flow }) {
  const [tried, setTried] = useState(false);
  const errors = checkDraft(a, draft);
  const invalid = Object.keys(errors).length > 0;
  return (
    <div className="space-y-4">
      <p className="text-sm">{m.mapping.intro}</p>
      <DetectedFields analysis={a} draft={draft} onChange={f.setDraft} showErrors={tried} openEditor={f.fix} />
      <LegacyMapping
        detected={a}
        submitLabel={importLabel(0)}
        busy={f.commit.isPending}
        failed={f.commit.isError}
        blockedReason={blockedReason(a, draft)}
        onConfirm={(mapping) => {
          setTried(true);
          if (!invalid) f.send(a, mapping);
        }}
        onCancel={f.reset}
      />
    </div>
  );
}

function Result({ f }: { f: Flow }) {
  const a = f.analyse.data;
  const scan = useScanReveal(a !== undefined && a.outcome !== 'REFUSED', f.file);
  if (f.analyse.isPending || (a !== undefined && a.outcome !== 'REFUSED' && !scan.complete)) {
    return <LiveScan stages={scanStages(a, scan.revealed)} reading={f.analyse.isPending} sheets={a?.outcome === 'READY' ? a.sheets : undefined} />;
  }
  if (f.analyse.isError) {
    return (
      <p role="alert" className="text-sm font-medium">
        {m.readFailed}
      </p>
    );
  }
  if (a === undefined) return null;
  if (a.outcome === 'REFUSED') return <RefusalCard refusal={refusalOfAnalysis(a)} onAnother={f.reset} />;
  if (f.draft === null) return null;
  const refused = f.commit.isError && !isExpired(f.commit.error) ? refusalOfError(f.commit.error) : null;
  if (refused !== null) {
    return <RefusalCard refusal={reachable(refused, projectEditable(a))} title={refusalMessages.importTitle} onAnother={f.reset} onChange={f.retry} />;
  }
  if (a.outcome === 'MAPPING_REQUIRED') return <MappingStep a={a} draft={f.draft} f={f} />;
  return (
    <AnalysisSummary
      analysis={a}
      draft={f.draft}
      onDraft={f.setDraft}
      busy={f.commit.isPending}
      failed={f.commit.isError && !isExpired(f.commit.error)}
      onImport={() => f.send(a)}
      onCancel={f.reset}
      openEditor={f.fix}
    />
  );
}

const canChangeProject = (a: UploadAnalysis | undefined): boolean =>
  a !== undefined && a.outcome !== 'REFUSED' && projectEditable(a);

/** The file card's second fact once the file is read: rows read, or the sheets of an unrecognised old-format file. */
const fileDetail = (a: UploadAnalysis | undefined): string | undefined => {
  if (a?.outcome === 'READY') return scanMessages.manifest.rowsRead(rowsRead(a));
  if (a?.outcome === 'MAPPING_REQUIRED') return scanMessages.sheets(a.sheets.length, a.sheet);
  return undefined;
};

const isExpired = (error: unknown): boolean => error instanceof ApiError && error.code === 'UPLOAD_EXPIRED';

interface ImportDialogProps {
  onClose: () => void;
  /** The import was accepted: the page selects the project. */
  onImported: (run: SyncRun) => void;
  onOpenProject: (projectId: string, path: ImportedPath) => void;
}

/** One step: drop a file, read what is in it, import. The summary is the dry run. */
export function ImportDialog({ onClose, onImported, onOpenProject }: ImportDialogProps) {
  const f = useImportFlow(onImported);
  const label = f.draft ? `${f.draft.code.trim()} ${f.draft.name.trim()}`.trim() : '';
  return (
    <Modal open busy={f.commit.isPending} onClose={onClose} title={m.title} description={m.description} size="lg">
      <div className="space-y-4">
        {f.done ? (
          <ImportDone
            accepted={f.done}
            projectLabel={label}
            onOpen={onOpenProject}
            onAnother={f.reset}
            onChange={f.retry}
            canChangeProject={canChangeProject(f.analyse.data)}
          />
        ) : (
          <>
            <DropZone
              file={f.file}
              detail={fileDetail(f.analyse.data)}
              busy={f.analyse.isPending || f.commit.isPending}
              onPick={f.pick}
              onRemove={f.reset}
            />
            {f.commit.isError && isExpired(f.commit.error) && (
              <p role="alert" className="text-sm font-medium">
                {m.expired}
              </p>
            )}
            {f.file !== null && <Result f={f} />}
          </>
        )}
      </div>
    </Modal>
  );
}

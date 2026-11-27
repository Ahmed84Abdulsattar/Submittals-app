'use client';

import { useRef, useState, type DragEvent } from 'react';
import { Button, Icon, IconButton } from '@innovo/ui';
import { flowMessages } from '../flow-messages';

const m = flowMessages.drop;

interface DropZoneProps {
  file: File | null;
  /** A second fact on the file card once the file is read ("462 rows read"). */
  detail?: string;
  /** Locks the zone while the file is being read or imported. */
  busy?: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}

const isXlsx = (file: File) => file.name.toLowerCase().endsWith('.xlsx');

interface ChosenFileProps {
  file: File;
  detail?: string;
  busy: boolean;
  onRemove: () => void;
}

/** The file card at the top of the manifest: name, size (and rows read), and a remove button. */
function ChosenFile({ file, detail, busy, onRemove }: ChosenFileProps) {
  return (
    <div data-testid="file-card" className="flex items-center gap-3 rounded-[14px] border border-hair bg-tint px-4 py-3">
      <Icon name="register" size={20} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={file.name}>
          {file.name}
        </p>
        <p className="text-xs text-fg-muted">{detail ? `${m.size(file.size)} · ${detail}` : m.size(file.size)}</p>
      </div>
      <IconButton icon="x" label={m.remove(file.name)} disabled={busy} onClick={onRemove} />
    </div>
  );
}

function useDropZone(busy: boolean, onPick: (file: File) => void) {
  const [over, setOver] = useState(false);
  const [wrongType, setWrongType] = useState(false);
  const take = (next: File | undefined) => {
    if (next === undefined) return;
    setWrongType(!isXlsx(next));
    if (isXlsx(next)) onPick(next);
  };
  const handlers = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      if (!busy) take(e.dataTransfer.files[0]);
    },
  };
  return { over, wrongType, take, handlers };
}

/**
 * Large drop area with a real "Choose a file" button. The native input is hidden; the button opens it, so keyboard,
 * click and drag-and-drop all work. A file that is not .xlsx is explained at once, before anything is sent.
 */
export function DropZone({ file, detail, busy = false, onPick, onRemove }: DropZoneProps) {
  const input = useRef<HTMLInputElement>(null);
  const z = useDropZone(busy, onPick);
  if (file !== null) return <ChosenFile file={file} detail={detail} busy={busy} onRemove={onRemove} />;
  return (
    <div
      role="group"
      aria-label={m.zoneLabel}
      data-over={z.over}
      {...z.handlers}
      className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border bg-tint px-6 py-10 text-center transition-colors data-[over=true]:border-accent data-[over=true]:bg-tint-hover"
    >
      <Icon name="import" size={40} className="text-fg-muted" />
      <p className="text-base font-semibold">{z.over ? m.over : m.title}</p>
      <Button icon="import" onClick={() => input.current?.click()}>
        {m.choose}
      </Button>
      <p className="text-sm text-fg-muted">{m.hint}</p>
      {z.wrongType && (
        <p role="alert" className="text-sm font-medium">
          {m.notXlsx}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        hidden
        data-testid="file-input"
        aria-label={m.choose}
        onChange={(e) => {
          z.take(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

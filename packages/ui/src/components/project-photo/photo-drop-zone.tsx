import { useState, type DragEvent, type ReactNode } from 'react';

/** Drag-and-drop handlers for one file: `over` while a file is held above the target, `onFile` with the first file. */
export function useFileDrop(onFile: (file: File) => void, disabled?: boolean) {
  const [over, setOver] = useState(false);
  const hasFiles = (event: DragEvent) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');
  const handlers = {
    onDragEnter: (event: DragEvent<HTMLElement>) => {
      if (disabled || !hasFiles(event)) return;
      event.preventDefault();
      setOver(true);
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (disabled || !hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node && event.currentTarget.contains(next))) setOver(false);
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      setOver(false);
      const file = event.dataTransfer?.files?.[0];
      if (!disabled && file) onFile(file);
    },
  };
  return { over, handlers };
}

export interface PhotoDropZoneProps {
  over: boolean;
  disabled?: boolean;
  hintId: string;
  hint: string;
  /** The "Choose photo" button. */
  children: ReactNode;
}

/**
 * The empty state of PhotoField: a dashed band that takes a dropped photo, with the file button for keyboard and touch
 * users (the drop is a shortcut, the button is the way). Drag handlers live on the whole field.
 */
export function PhotoDropZone({ over, disabled, hintId, hint, children }: PhotoDropZoneProps) {
  return (
    <div
      className="ui-photo-drop"
      data-over={over ? '' : undefined}
      aria-disabled={disabled || undefined}
    >
      <p className="m-0 text-sm font-medium text-fg">
        {over ? 'Drop to upload' : 'Drop a photo here, or'}
      </p>
      {children}
      <p id={hintId} className="m-0 text-xs text-fg-muted">
        {hint}
      </p>
    </div>
  );
}

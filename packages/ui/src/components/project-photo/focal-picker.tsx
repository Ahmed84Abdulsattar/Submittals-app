import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { clampFocal, focalText, type FocalPoint } from './focal';

export interface FocalPickerProps {
  url: string;
  focal: FocalPoint;
  /** Every move (drag, key): the previews follow it. */
  onMove: (focal: FocalPoint) => void;
  /** The end of a gesture (pointer up, key up): the time to save. */
  onCommit: (focal: FocalPoint) => void;
  disabled?: boolean;
  /** Id of the text that explains the gesture. */
  describedBy?: string;
}

const KEY_STEP: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const isFocalKey = (key: string) => key in KEY_STEP || key === 'Home' || key === 'End';

/** The focal point a key moves to (1 %, Shift 10 %; Home / End = left / right edge), or null for other keys. */
export function focalForKey(focal: FocalPoint, key: string, shift: boolean): FocalPoint | null {
  const step = shift ? 10 : 1;
  const dir = KEY_STEP[key];
  if (dir) return clampFocal({ x: focal.x + dir[0] * step, y: focal.y + dir[1] * step });
  if (key === 'Home') return { x: 0, y: clampFocal(focal).y };
  if (key === 'End') return { x: 100, y: clampFocal(focal).y };
  return null;
}

/** Focal point from a pointer position over the picture box (which shrink-wraps the whole photo). */
function fromPointer(event: PointerEvent<HTMLElement>, box: HTMLElement): FocalPoint {
  const rect = box.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return clampFocal({ x: 50, y: 50 });
  return clampFocal({
    x: ((event.clientX - rect.left) / rect.width) * 100,
    y: ((event.clientY - rect.top) / rect.height) * 100,
  });
}

/** Pointer + keyboard gesture of the picker: live moves, one commit at the end of each gesture. */
function useFocalGesture({ focal, onMove, onCommit, disabled }: FocalPickerProps) {
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLDivElement>(null);
  const last = useRef(focal);
  const [dragging, setDragging] = useState(false);
  const move = (next: FocalPoint) => {
    last.current = next;
    onMove(next);
  };
  const end = () => {
    if (dragging) onCommit(last.current);
    setDragging(false);
  };
  const pointer = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (disabled || !box.current || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDragging(true);
      handle.current?.focus({ preventScroll: true });
      move(fromPointer(event, box.current));
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) =>
      dragging && box.current && move(fromPointer(event, box.current)),
    onPointerUp: end,
    onPointerCancel: end,
  };
  const keys = {
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      const next = disabled ? null : focalForKey(focal, event.key, event.shiftKey);
      if (!next) return;
      event.preventDefault();
      move(next);
    },
    onKeyUp: (event: KeyboardEvent<HTMLDivElement>) => {
      if (!disabled && isFocalKey(event.key)) onCommit(last.current);
    },
  };
  return { box, handle, dragging, pointer, keys };
}

/**
 * The whole photo with a draggable focal handle. Click or drag anywhere on the photo; or focus the handle and use the
 * arrow keys (1 %, Shift 10 %), Home / End for the left / right edge. The handle is a slider whose value text says
 * both axes ("40% across, 30% down"). Its position is an image coordinate, so it is physical left / top.
 */
export function FocalPicker(props: FocalPickerProps) {
  const { box, handle, dragging, pointer, keys } = useFocalGesture(props);
  const f = clampFocal(props.focal);
  return (
    <div ref={box} className="ui-focal" data-dragging={dragging ? '' : undefined} {...pointer}>
      <img src={props.url} alt="" draggable={false} />
      <div
        ref={handle}
        role="slider"
        tabIndex={props.disabled ? -1 : 0}
        aria-label="Focal point"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(f.x)}
        aria-valuetext={focalText(f)}
        aria-describedby={props.describedBy}
        aria-disabled={props.disabled || undefined}
        className="ui-focal-handle"
        style={{ left: `${f.x}%`, top: `${f.y}%` }}
        {...keys}
      />
    </div>
  );
}

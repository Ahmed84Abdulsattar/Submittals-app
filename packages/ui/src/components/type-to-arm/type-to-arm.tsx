import type { CSSProperties } from 'react';
import { cx } from '../../lib/cx';
import { Button } from '../button/button';

/**
 * Share of the code typed correctly from the start (0 to 1): each correct character adds 1 / n; the first wrong
 * character stops the fill there. Surrounding spaces are ignored; text beyond the code never completes it.
 */
export function armProgress(typed: string, code: string): number {
  if (code.length === 0) return 0;
  const text = typed.trim();
  let ok = 0;
  while (ok < text.length && ok < code.length && text[ok] === code[ok]) ok += 1;
  if (text.length > code.length && ok === code.length) return (code.length - 1) / code.length;
  return ok / code.length;
}

/** True when the typed text is exactly the code (case-sensitive, as the Project Code cell C4). */
export const isArmed = (typed: string, code: string) => code.length > 0 && typed.trim() === code;

export interface TypeToArmProps {
  /** What must be typed, e.g. the Project Code "i150". */
  code: string;
  /** The current text of the confirmation field (the field is the caller's, so it keeps its own label and error). */
  typed: string;
  onConfirm: () => void;
  /** Other conditions met (the preview of what goes has loaded). Default true. */
  ready?: boolean;
  busy?: boolean;
  /** Label before the code is complete. Default "Type i150 to delete". */
  unarmedLabel?: (code: string) => string;
  /** Label once armed. Default "Delete i150". */
  armedLabel?: (code: string) => string;
  className?: string;
}

/**
 * Danger button armed by typing the code (v2-direction section 14.3, project settings danger zone): a fill layer
 * grows from the start by 1 / n per correct character (`scaleX`, 120 ms quart); a wrong character simply stops the
 * fill (nothing shakes). The label reads "Type i150 to delete" until the code is complete, then "Delete i150", and
 * only then is the button enabled. Reduced motion: the fill changes without the transition.
 */
export function TypeToArm({ code, typed, onConfirm, ready = true, busy, unarmedLabel, armedLabel, className }: TypeToArmProps) {
  const armed = isArmed(typed, code);
  const progress = armed ? 1 : armProgress(typed, code);
  const label = armed ? (armedLabel ?? ((c: string) => `Delete ${c}`))(code) : (unarmedLabel ?? ((c: string) => `Type ${c} to delete`))(code);
  return (
    <Button
      variant="danger"
      loading={busy}
      disabled={!armed || !ready}
      onClick={onConfirm}
      style={{ '--arm': progress } as CSSProperties}
      data-armed={armed || undefined}
      className={cx('ui-arm relative isolate overflow-hidden', className)}
    >
      <span aria-hidden="true" className="ui-arm-fill" />
      {label}
    </Button>
  );
}

'use client';

import { Button, Notice } from '@innovo/ui';
import type { FixTarget, Refusal } from '../lib/refusal';
import { refusalMessages as m } from '../refusal-messages';

interface RefusalCardProps {
  refusal: Refusal;
  title?: string;
  onAnother: () => void;
  /** Shown only when the refusal can be fixed in the panel (wrong project or log type). */
  onChange?: (fix: FixTarget) => void;
}

/** Why the file or the import was refused (the server's words) and what to do; never a bare "Refused". */
export function RefusalCard({ refusal, title = m.title, onAnother, onChange }: RefusalCardProps) {
  const fix = refusal.fix;
  return (
    <Notice tone="danger" role="alert" title={title}>
      <div className="mt-2 space-y-1 text-fg">
        <p className="font-semibold">{m.reasonLabel}</p>
        <ul className="list-disc space-y-1 ps-5 [overflow-wrap:anywhere]">
          {refusal.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
      <div className="mt-3 space-y-1 text-fg">
        <p className="font-semibold">{m.adviceLabel}</p>
        <p>{refusal.advice}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {fix !== null && onChange && (
          <Button size="sm" onClick={() => onChange(fix)}>
            {m.change}
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={onAnother}>
          {m.another}
        </Button>
      </div>
    </Notice>
  );
}

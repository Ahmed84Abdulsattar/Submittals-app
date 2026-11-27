'use client';

import { Button, Icon } from '@innovo/ui';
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
    <section role="alert" aria-label={title} className="space-y-3 rounded-lg border border-rejected bg-rejected-tint p-4">
      <h3 className="flex items-center gap-2 text-base font-semibold">
        <Icon name="alert" size={18} />
        {title}
      </h3>
      <div className="space-y-1 text-sm">
        <p className="font-semibold">{m.reasonLabel}</p>
        <ul className="list-disc space-y-1 ps-5 [overflow-wrap:anywhere]">
          {refusal.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
      <div className="space-y-1 text-sm">
        <p className="font-semibold">{m.adviceLabel}</p>
        <p>{refusal.advice}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {fix !== null && onChange && (
          <Button size="sm" onClick={() => onChange(fix)}>
            {m.change}
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={onAnother}>
          {m.another}
        </Button>
      </div>
    </section>
  );
}

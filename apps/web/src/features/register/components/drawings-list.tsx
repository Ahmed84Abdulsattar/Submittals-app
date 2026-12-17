'use client';

import type { DrawingLine } from '@innovo/contracts';
import { useFirstRows } from '@/shared/lists';
import { formatValue } from '../lib/labels';
import { registerMessages } from '../messages';

const text = registerMessages.drawings;

/** The drawing lines of a combined legacy Shop Drawing submittal (ADR-0011 A2): ten, then "Show all". Nothing is shown when there are none. */
export function DrawingsList({ drawings }: { drawings: readonly DrawingLine[] }) {
  const { shown, toggle } = useFirstRows(drawings);
  if (drawings.length === 0) return null;
  return (
    <section aria-labelledby="drawings-heading" className="flex flex-col gap-2">
      <h3 id="drawings-heading" className="text-base font-semibold">
        {text.heading}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <caption className="sr-only">{text.caption}</caption>
          <thead>
            <tr className="border-b border-line text-fg-muted">
              <th scope="col" className="py-2 pe-3 text-start font-medium">{text.drawingNo}</th>
              <th scope="col" className="py-2 pe-3 text-start font-medium">{text.title}</th>
              <th scope="col" className="py-2 text-start font-medium">{text.status}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((line, index) => (
              <tr key={`${line.drawingNo ?? ''}-${index}`} className="border-b border-line">
                <td className="py-2 pe-3">{formatValue(line.drawingNo)}</td>
                <td className="py-2 pe-3">{formatValue(line.title)}</td>
                <td className="py-2">{formatValue(line.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {toggle}
    </section>
  );
}

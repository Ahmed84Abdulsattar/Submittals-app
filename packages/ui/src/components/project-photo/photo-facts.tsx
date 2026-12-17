import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';

export interface PhotoFact {
  /** Stable key (and the React key). */
  id: string;
  /** 11 px caps label, e.g. "Review days". */
  label: string;
  value: ReactNode;
  /** Optional test id on the fact (label + value). */
  testId?: string;
  /** A sentence rather than a figure: a line of its own under the others. */
  wide?: boolean;
}

export interface PhotoFactsProps {
  /** Accessible name of the list; it is a labelled region, e.g. "Project facts". */
  label: string;
  facts: readonly PhotoFact[];
}

/**
 * The project's facts inside its photo banner (audit D54: the separate fact strip was a third surface type): label +
 * a small title block of label-above-value cells on one row, divided by hairlines; two per row in a banner narrower than 600 px. Pass it as
 * `ProjectHero`'s `facts`.
 */
export function PhotoFacts({ label, facts }: PhotoFactsProps) {
  return (
    <section aria-label={label}>
      <ul className="ui-photo-facts">
        {facts.map((f) => (
          <li key={f.id} className={cx('ui-photo-fact', f.wide && 'ui-photo-fact--wide')} data-testid={f.testId}>
            <span className="ui-photo-fact__label">{f.label}</span>
            <span className="ui-photo-fact__value">{f.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

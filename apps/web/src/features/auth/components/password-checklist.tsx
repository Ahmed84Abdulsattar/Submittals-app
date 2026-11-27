'use client';

import { PASSWORD_RULES, type PasswordRuleId } from '@innovo/contracts';
import { Icon, cx } from '@innovo/ui';
import { useState } from 'react';
import { authMessages as m } from '../messages';

/** What changed since the previous answer, as one sentence ("A digit: met. A letter: not met."). */
function changesBetween(before: readonly PasswordRuleId[], after: readonly PasswordRuleId[]): string {
  return PASSWORD_RULES.flatMap(({ id, label }) => {
    const was = !before.includes(id);
    const is = !after.includes(id);
    if (was === is) return [];
    return [`${label}: ${is ? m.checklist.met : m.checklist.notMet}.`];
  }).join(' ');
}

/**
 * The announcement of the last change, kept from render to render (React's "store information from previous renders"
 * pattern, no effect): a screen reader hears only what just changed, never the whole list on every key press.
 */
function useChangeAnnouncement(failed: readonly PasswordRuleId[]): string {
  const key = failed.join(',');
  const [previous, setPrevious] = useState({ key, failed, said: '' });
  if (previous.key !== key) {
    const said = changesBetween(previous.failed, failed);
    setPrevious({ key, failed, said });
    return said;
  }
  return previous.said;
}

/**
 * The password rules of the new password (D61), live as the user types: each one turns into a check when it is met.
 * Met / not met is said in words (icon shape and hidden text, never colour alone); `data-met` is the test hook.
 */
export function PasswordChecklist({ failed }: { failed: readonly PasswordRuleId[] }) {
  const said = useChangeAnnouncement(failed);
  return (
    <div className="-mt-2">
      <ul aria-label={m.checklist.title} className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {PASSWORD_RULES.map(({ id, label }) => {
          const met = !failed.includes(id);
          return (
            <li key={id} data-met={met} className={cx('flex items-center gap-2', met ? 'text-fg' : 'text-fg-muted')}>
              <Icon name={met ? 'check-circle' : 'circle'} size={16} className={cx('shrink-0', met && 'text-approved')} />
              <span>
                {label}
                <span className="sr-only">{met ? ` (${m.checklist.met})` : ` (${m.checklist.notMet})`}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </div>
  );
}

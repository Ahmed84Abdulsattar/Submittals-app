'use client';

import type { Role } from '@innovo/contracts';
import { abilitiesOf } from '../lib/role-abilities';
import { ROLES } from '../lib/user-form';
import { usersMessages as m } from '../messages';

/** Short "what each role can do" list; the role being chosen is marked. */
export function RoleGuide({ selected }: { selected: Role }) {
  return (
    <section aria-label={m.roleGuide.title} className="rounded-md border border-border bg-surface-muted p-3 text-sm">
      <h3 className="mb-2 font-semibold">{m.roleGuide.title}</h3>
      <dl className="space-y-2">
        {ROLES.map((role) => (
          <div key={role} data-selected={role === selected} className="data-[selected=true]:font-medium">
            <dt className="font-semibold">{m.roles[role]}</dt>
            <dd className="text-fg-muted">{abilitiesOf(role).join(' ')}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

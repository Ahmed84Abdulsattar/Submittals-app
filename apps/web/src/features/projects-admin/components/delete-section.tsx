'use client';

import { useId, useState } from 'react';
import { Button } from '@innovo/ui';
import { deleteMessages } from '../delete-messages';
import { DeleteProjectDialog, type DeletableProject } from './delete-project-dialog';

const m = deleteMessages.section;

/** A 1 px dashed rule in rejected ink with the "Danger zone" label sitting on it (v4 §14.3). */
function ZoneRule({ id }: { id: string }) {
  return (
    <div className="relative flex items-center">
      <span aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-dashed border-rejected" />
      <h2 id={id} className="relative ms-6 bg-page px-2 text-sm font-semibold text-fg">
        {m.zone}
      </h2>
    </div>
  );
}

/**
 * The danger zone, at the end of the Details tab: a 32 px gap and the dashed rule, then a solid surface with a rejected
 * border. "Delete project" opens the dialog that lists what goes and is armed by typing the Project Code.
 */
export function DeleteSection({ project, onDeleted }: { project: DeletableProject; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="mt-8 space-y-4">
      <ZoneRule id={heading} />
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-rejected bg-card p-4 sm:p-6">
        <div className="max-w-prose space-y-1">
          <h3 className="text-base font-semibold">{m.title}</h3>
          <p className="text-sm text-fg-muted">{m.description}</p>
        </div>
        <Button variant="danger" onClick={() => setOpen(true)}>
          {m.button}
        </Button>
      </div>
      {open && <DeleteProjectDialog project={project} onClose={() => setOpen(false)} onDeleted={onDeleted} />}
    </section>
  );
}

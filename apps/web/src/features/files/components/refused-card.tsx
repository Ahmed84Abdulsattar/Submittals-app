import type { FileDetail } from '@innovo/contracts';
import { Icon } from '@innovo/ui';
import { detailMessages } from '../messages';

const m = detailMessages.refused;

/** A refused file: the server's reason and what to do (Delete is in the page header). Never a bare "Refused". */
export function RefusedCard({ file }: { file: FileDetail }) {
  return (
    <section role="alert" aria-label={m.title} className="space-y-2 rounded-md border border-rejected bg-rejected-tint p-4 text-sm">
      <h2 className="flex items-center gap-2 font-semibold">
        <Icon name="alert" size={18} />
        {m.title}
      </h2>
      <p>
        <span className="font-semibold">{m.reason}: </span>
        <span className="[overflow-wrap:anywhere]">{file.refusedReason ?? m.unknown}</span>
      </p>
      <p>{m.advice}</p>
    </section>
  );
}

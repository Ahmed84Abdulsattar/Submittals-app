import type { FileDetail } from '@innovo/contracts';
import { Notice } from '@innovo/ui';
import { detailMessages } from '../messages';

const m = detailMessages.refused;

/** A refused file: the server's reason and what to do (Delete is in the page header). Never a bare "Refused". */
export function RefusedCard({ file }: { file: FileDetail }) {
  return (
    <Notice tone="danger" role="alert" title={m.title}>
      <p className="m-0 text-fg">
        <span className="font-semibold">{m.reason}: </span>
        <span className="[overflow-wrap:anywhere]">{file.refusedReason ?? m.unknown}</span>
      </p>
      <p className="m-0 mt-1">{m.advice}</p>
    </Notice>
  );
}

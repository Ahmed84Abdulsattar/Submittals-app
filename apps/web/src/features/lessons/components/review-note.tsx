import { Icon } from '@innovo/ui';
import { lessonsMessages as m } from '../messages';

/** The reviewer's note on a returned lesson or change: what the author must do next. */
export function ReviewNote({ note, by }: { note: string; by?: string | undefined }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-rejected bg-rejected-tint p-3 text-sm">
      <Icon name="revise" size={20} className="shrink-0" />
      <div className="min-w-0">
        <p className="font-semibold">
          {m.review.noteTitle}
          {by !== undefined && <span className="font-normal"> {by}</span>}
        </p>
        <p className="whitespace-pre-wrap break-words">{note}</p>
      </div>
    </div>
  );
}

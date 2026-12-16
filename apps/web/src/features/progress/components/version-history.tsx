import { Button, Card, DataTable, type Column } from '@innovo/ui';
import type { SnapshotVersion } from '@innovo/contracts';
import { formatDateTime } from '@/shared/kpi';
import { progressMessages } from '../messages';

const text = progressMessages.versions;
const TRIGGER: Record<SnapshotVersion['trigger'], string> = { CLOSE: text.close, AUTO: text.auto, BASELINE: text.baseline, RECLOSE: text.reclose };

interface VersionHistoryProps {
  versions: readonly SnapshotVersion[];
  /** The version on screen. */
  shown: number;
  onShow: (version: number) => void;
}

function columns({ shown, onShow }: Pick<VersionHistoryProps, 'shown' | 'onShow'>): readonly Column<SnapshotVersion>[] {
  return [
    {
      id: 'version',
      header: text.version,
      cell: (v) =>
        v.version === shown ? (
          <span className="font-medium">{`v${v.version} (${text.viewing.toLowerCase()})`}</span>
        ) : (
          <Button size="sm" variant="ghost" aria-label={text.view(v.version)} onClick={() => onShow(v.version)}>
            {`v${v.version}`}
          </Button>
        ),
    },
    { id: 'trigger', header: text.trigger, cell: (v) => TRIGGER[v.trigger] },
    { id: 'by', header: text.by, cell: (v) => v.closedBy?.name ?? text.system },
    { id: 'when', header: text.when, cell: (v) => formatDateTime(v.closedAt) },
    { id: 'reason', header: text.reason, wrap: true, className: 'min-w-56', cell: (v) => v.reason ?? text.noReason },
  ];
}

/** Every close and re-close of the month, newest first: trigger, who, when and why. Older versions stay readable. */
export function VersionHistory({ versions, shown, onShow }: VersionHistoryProps) {
  return (
    <Card title={text.heading} flush lift={false}>
      <DataTable caption={text.caption} columns={columns({ shown, onShow })} rows={versions} getRowId={(v) => String(v.version)} />
    </Card>
  );
}

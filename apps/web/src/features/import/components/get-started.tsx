'use client';

import { Button, Card } from '@innovo/ui';
import { usePermissions } from '@/shared/session';
import { importMessages } from '../messages';

const m = importMessages.start;

/** Fresh database: no project exists, so the first upload (or "New project") creates it. */
export function GetStarted({ onUpload }: { onUpload: () => void }) {
  const { can } = usePermissions();
  const canUpload = can('sync:run');
  return (
    <Card title={m.title} description={m.description} lift={false}>
      <div className="flex flex-wrap items-center gap-3">
        {canUpload && (
          <Button icon="import" onClick={onUpload}>
            {m.upload}
          </Button>
        )}
      </div>
    </Card>
  );
}

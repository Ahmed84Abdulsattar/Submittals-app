import { MockDb } from './db';
import { createContext } from './context';
import { collaborationHandlers } from './routes/collaboration';
import { correctionListHandlers } from './routes/correction-lists';
import { correctionHandlers } from './routes/corrections';
import { devHandlers } from './routes/dev';
import { exportHandlers } from './routes/exports';
import { filesHandlers } from './routes/files';
import { subcontractorMergeHandlers } from './routes/subcontractor-merges';
import { integrationHandlers } from './routes/integrations';
import { issueHandlers } from './routes/issues';
import { kpiHandlers } from './routes/kpis';
import { lessonHandlers } from './routes/lessons';
import { monthReportHandlers } from './routes/month-reports';
import { projectImageHandlers } from './routes/project-image';
import { projectHandlers } from './routes/projects';
import { sessionHandlers } from './routes/session';
import { snapshotHandlers } from './routes/snapshots';
import { submittalHandlers } from './routes/submittals';
import { updatesHandlers } from './routes/updates';
import { importsHandlers } from './routes/imports';
import { syncHandlers } from './routes/sync';
import { userHandlers } from './routes/users';
import { randomId } from './ids';
import { seedDemoData } from './seed';
import type { Store } from './store';

export interface MockApiDeps {
  store: Store;
  /** Clock; tests pin it so derived values (days under review, overdue, closed months) are stable. */
  now?: () => Date;
  newId?: () => string;
  /** Fills an empty store; tests pass a smaller seed. */
  seed?: typeof seedDemoData;
}

/**
 * Mock API request handlers. Paths and bodies follow @innovo/contracts exactly, like the future backend
 * (docs/api/conventions.md). The `*` prefix matches any origin, so the same handlers work in the browser and in Node tests.
 */
export function createHandlers({
  store,
  now = () => new Date(),
  newId = randomId,
  seed = seedDemoData,
}: MockApiDeps) {
  const ctx = createContext({ db: new MockDb(store), now, newId, seed });
  return [
    ...sessionHandlers(ctx),
    ...devHandlers(ctx),
    ...userHandlers(ctx),
    ...integrationHandlers(ctx),
    ...projectHandlers(ctx),
    ...projectImageHandlers(ctx),
    ...submittalHandlers(ctx),
    ...updatesHandlers(ctx),
    ...correctionHandlers(ctx),
    ...correctionListHandlers(ctx),
    ...collaborationHandlers(ctx),
    ...kpiHandlers(ctx),
    ...subcontractorMergeHandlers(ctx),
    ...snapshotHandlers(ctx),
    ...monthReportHandlers(ctx),
    ...syncHandlers(ctx),
    ...importsHandlers(ctx),
    ...filesHandlers(ctx),
    ...issueHandlers(ctx),
    ...lessonHandlers(ctx),
    ...exportHandlers(ctx),
  ];
}

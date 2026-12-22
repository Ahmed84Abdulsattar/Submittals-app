import { describe } from 'vitest';
import { describeAsBuilt } from './as-built-tests';
import { describeBasics } from './basics-tests';
import { describeCollaboration } from './collaboration-tests';
import { describeCorrections } from './corrections-tests';
import { describeFiles } from './files-tests';
import { makeClients, type Shared } from './helpers';
import { describeLessons } from './lessons-tests';
import { describeKpis } from './kpi-tests';
import { describeShopDrawingKpis } from './sd-kpi-tests';
import { describeImportFlow } from './import-flow-tests';
import { describeImportProjectCode } from './import-code-tests';
import { describeIssueCategories } from './issue-categories-tests';
import { describeIssueStatus } from './issue-status-tests';
import { describeIssueSubmittals } from './issue-submittals-tests';
import { describeLegacySwitch } from './legacy-switch-tests';
import { describeLegacy } from './legacy-tests';
import { describePackages } from './packages-tests';
import { describeFigureRows } from './figure-rows-tests';
import { describeUpdates } from './updates-tests';
import { describeProjectCreate } from './projects-create-tests';
import { describeProjectDelete } from './projects-delete-tests';
import { describeProjectImage } from './project-image-tests';
import { describeRegister } from './register-tests';
import { describeSnapshots } from './snapshot-tests';
import { describeSubcontractorMerges } from './subcontractor-merge-tests';
import { describeSubcontractors } from './subcontractor-tests';
import { describeSync } from './sync-tests';
import { describeUsers } from './users-tests';
import type { ContractTarget } from './target';

/**
 * One suite for every ApiClient method, run against the real API on an empty database. The tests are ordered and share the API's state (upload -> approve ->
 * read -> correct -> close months), exactly like a user session. They create their own projects (`ctr1`, `ctr2`), so
 * they need no seeded data and leave the other projects alone.
 */
export function describeApiContract(name: string, target: ContractTarget): void {
  describe(`API contract (${name})`, () => {
    const clients = makeClients(target);
    const shared: Shared = { projectId: '', otherProjectId: '' };
    describeBasics(clients);
    describeSync(clients, target, shared);
    describeKpis(clients, target, shared);
    describeShopDrawingKpis(clients, target);
    describeSubcontractors(clients, target, shared);
    describeSubcontractorMerges(clients, shared);
    describeRegister(clients, target, shared);
    describeCorrections(clients, target, shared);
    describeCollaboration(clients, target, shared);
    describeIssueStatus(clients);
    describeIssueSubmittals(clients, shared);
    describeIssueCategories(clients, target);
    describeSnapshots(clients, target, shared);
    describeLegacy(clients, shared);
    describeImportFlow(clients, shared);
    describeImportProjectCode(clients);
    describeAsBuilt(clients);
    describePackages(clients, target, shared);
    describeFigureRows(clients, shared);
    describeUpdates(clients);
    describeUsers(clients, target, shared);
    describeLessons(clients);
    describeProjectCreate(clients);
    describeFiles(clients);
    describeLegacySwitch(clients);
    describeProjectDelete(clients);
    describeProjectImage(clients);
  });
}

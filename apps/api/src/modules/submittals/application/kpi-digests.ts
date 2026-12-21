import { KPI_DIGEST_REVISION, digestOf, type KpiDigest, type LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { RegisterIndexBusyError } from '../domain/errors';
import type { ProjectContext } from './ports';
import { REGISTER_INDEX_STORE, type RegisterIndexStore } from './register-index.port';
import { RegisterPages } from './register-pages';

/** The digest of a log with no rows (no `log_versions`, so never indexed): computed, as ADR-0030 section 3 says. */
const emptyDigest = (project: ProjectContext, logType: LogType, today: string): KpiDigest =>
  digestOf({ rows: [], settings: project.settings }, { today, filter: { logTypes: [logType] } });

/**
 * The stored KPI digest of one log type of each project (ADR-0030 section 3), read after the register guard has made every
 * log fresh (or answered RegisterIndexBusy). In the order of `projectIds`, each once; an unknown project answers
 * ProjectNotFound. A digest of another revision can only come from a writer of another release running at the same
 * time: the read answers busy rather than mix revisions.
 */
@Injectable()
export class KpiDigests {
  constructor(
    @Inject(RegisterPages) private readonly pages: RegisterPages,
    @Inject(REGISTER_INDEX_STORE) private readonly store: RegisterIndexStore,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async of(projectIds: readonly string[], logType: LogType): Promise<ReadonlyMap<string, KpiDigest>> {
    const projects = await this.pages.ready(projectIds, logType);
    const stored = await this.store.kpiDigestsOf(projects.ids, logType);
    if (stored.some((s) => s.digestRevision !== KPI_DIGEST_REVISION)) throw new RegisterIndexBusyError();
    const byId = new Map(stored.map((s) => [s.projectId, s.digest] as const));
    const today = this.clock.today();
    return new Map(
      projects.ids.flatMap((id) => {
        const project = projects.byId.get(id);
        if (project === undefined) return [];
        return [[id, byId.get(id) ?? emptyDigest(project, logType, today)] as const];
      }),
    );
  }
}

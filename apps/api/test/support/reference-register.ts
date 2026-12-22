import type { FilterOptions, PortfolioFilters, PortfolioSubmittalQuery, Submittal, SubmittalPage } from '@innovo/contracts';
import type { SheetSpec } from '@innovo/importer';
import type { INestApplication } from '@nestjs/common';
import { criteriaOf, sortOf } from '../../src/modules/submittals/application/criteria';
import { presentSubmittal } from '../../src/modules/submittals/application/present-submittal';
import { registerSheets } from '../../src/modules/submittals/application/register-sheets';
import { EvaluatedLogs } from '../../src/modules/submittals/application/evaluated-logs';
import { PROJECT_SETTINGS_READER, type ProjectSettingsReader } from '../../src/modules/submittals/application/ports';
import type { LoadedViews } from '../../src/modules/submittals/application/row-view-loader';
import { loadAll, type LoadAllSource } from '../../src/modules/submittals/application/load-all.fixture';
import { filterOptionsOf } from '../../src/modules/submittals/domain/filter-options';
import { registerPredicate } from '../../src/modules/submittals/domain/register';
import { sortViews } from '../../src/modules/submittals/domain/sort';
import { pageWindow, slicePage } from '../../src/platform/paging';

/**
 * The register as it was answered before ADR-0029, kept as the reference the register index must equal: every row of
 * every asked log loaded and evaluated together (`loadAll`), then `registerPredicate` + `sortViews` + `slicePage` +
 * `presentSubmittal`, and `filterOptionsOf` over the live rows. One project's register was the same with that project
 * alone (`page([projectId], ...)`, `options([projectId], ...)`). Run it as the same actor as the path it is compared with.
 */
export interface ReferenceRegister {
  page(visible: readonly string[], query: PortfolioSubmittalQuery): Promise<SubmittalPage>;
  options(visible: readonly string[], logType: PortfolioSubmittalQuery['logType']): Promise<FilterOptions>;
  /** The export of one project (`selectRegister` + `registerSheets`); exports are per project (ADR-0031). */
  projectSheets(projectId: string, filters: PortfolioFilters): Promise<SheetSpec[]>;
}

const narrowed = (visible: readonly string[], projectIds: readonly string[] | undefined): string[] =>
  visible.filter((id) => projectIds === undefined || projectIds.length === 0 || projectIds.includes(id));

/** The visible rows of the asked projects, filtered and sorted, each presented with its own project's settings. */
async function selected(loader: LoadAllSource, visible: readonly string[], filters: PortfolioFilters): Promise<Submittal[]> {
  const scope = { retired: filters.includeRetired === true, removed: filters.includeRemoved === true, logType: filters.logType };
  const loaded: LoadedViews[] = await loadAll(loader, narrowed(visible, filters.projectIds), scope);
  const byId = new Map(loaded.map((l) => [l.project.id, l] as const));
  const predicate = registerPredicate(criteriaOf(filters));
  const views = sortViews(loaded.flatMap((l) => l.views.filter(predicate)), sortOf(filters));
  return views.flatMap((v) => {
    const own = byId.get(v.stored.projectId);
    return own === undefined ? [] : [presentSubmittal(v, own.project.settings, own.revisions)];
  });
}

export function referenceRegister(app: INestApplication): ReferenceRegister {
  const loader: LoadAllSource = {
    logs: app.get(EvaluatedLogs, { strict: false }),
    projects: app.get<ProjectSettingsReader>(PROJECT_SETTINGS_READER, { strict: false }),
  };
  return {
    async page(visible, query) {
      return slicePage(await selected(loader, visible, query), pageWindow(query));
    },
    async options(visible, logType) {
      const loaded = await loadAll(loader, visible, { retired: false, removed: false, logType });
      return filterOptionsOf(loaded.flatMap((l) => l.views));
    },
    async projectSheets(projectId, filters) {
      return registerSheets(await selected(loader, [projectId], filters));
    },
  };
}

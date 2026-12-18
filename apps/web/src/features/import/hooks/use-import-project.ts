import type { ProjectSummary } from '@innovo/contracts';
import { useProjectChoice } from '@/shared/filters';

const hasShopDrawings = (project: ProjectSummary): boolean => project.logTypes.includes('SD');

/** The project the Import screens work on: the chosen one, else the first with a Shop Drawing log (D45). */
export const useImportProject = () => useProjectChoice(hasShopDrawings);

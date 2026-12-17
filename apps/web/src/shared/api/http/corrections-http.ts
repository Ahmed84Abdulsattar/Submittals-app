import {
  CorrectionPageSchema,
  CorrectionSchema,
  correctionQueryToParams,
  type Correction,
  type CorrectionFilters,
  type CorrectionListQuery,
  type CorrectionPage,
  type CreateCorrection,
  type PortfolioCorrectionFilters,
  type PortfolioCorrectionQuery,
  type ResolveCorrection,
  type WithdrawCorrection,
} from '@innovo/contracts';
import { enc, projectPath, submittalPath } from './http-base';
import { SyncHttp } from './sync-http';

const correctionPath = (projectId: string, correctionId: string): string =>
  `${projectPath(projectId)}/corrections/${enc(correctionId)}`;

/** Technical Manager corrections (ADR-0012): of a row, of a project and across projects. */
export abstract class CorrectionsHttp extends SyncHttp {
  createCorrection(
    projectId: string,
    submittalId: string,
    input: CreateCorrection,
  ): Promise<Correction> {
    return this.transport.json(
      'POST',
      `${submittalPath(projectId, submittalId)}/corrections`,
      CorrectionSchema,
      {
        json: input,
      },
    );
  }

  listRowCorrections(projectId: string, submittalId: string): Promise<CorrectionPage> {
    return this.transport.json(
      'GET',
      `${submittalPath(projectId, submittalId)}/corrections`,
      CorrectionPageSchema,
    );
  }

  listCorrections(projectId: string, query: CorrectionListQuery = {}): Promise<CorrectionPage> {
    return this.transport.json(
      'GET',
      `${projectPath(projectId)}/corrections`,
      CorrectionPageSchema,
      {
        params: correctionQueryToParams(query),
      },
    );
  }

  withdrawCorrection(
    projectId: string,
    correctionId: string,
    input: WithdrawCorrection,
  ): Promise<Correction> {
    return this.transport.json(
      'POST',
      `${correctionPath(projectId, correctionId)}/withdraw`,
      CorrectionSchema,
      {
        json: input,
      },
    );
  }

  resolveCorrection(
    projectId: string,
    correctionId: string,
    input: ResolveCorrection,
  ): Promise<Correction> {
    return this.transport.json(
      'POST',
      `${correctionPath(projectId, correctionId)}/resolve`,
      CorrectionSchema,
      {
        json: input,
      },
    );
  }

  listPortfolioCorrections(query: PortfolioCorrectionQuery = {}): Promise<CorrectionPage> {
    return this.transport.json('GET', '/portfolio/corrections', CorrectionPageSchema, {
      params: correctionQueryToParams(query),
    });
  }

  exportCorrections(projectId: string, filters: CorrectionFilters): Promise<Blob> {
    return this.transport.blob('GET', `${projectPath(projectId)}/exports/corrections`, {
      params: correctionQueryToParams(filters),
    });
  }

  exportPortfolioCorrections(filters: PortfolioCorrectionFilters): Promise<Blob> {
    return this.transport.blob('GET', '/portfolio/exports/corrections', {
      params: correctionQueryToParams(filters),
    });
  }
}

import type { HttpApiClient } from '../http-api-client';

/** The fields of docs/data/fixtures/ms-sample-expected.json that the suite compares against. */
export interface MsSampleExpected {
  readonly reportDate: string;
  readonly rows: number;
  readonly revisionStates: { readonly L: number; readonly S: number; readonly X: number };
  readonly latestStatusCounts: Readonly<Record<string, number>>;
  readonly kpis: {
    readonly total: number;
    readonly approved: number;
    readonly underReview: number;
    readonly reviseOrRejected: number;
    readonly overdue: number;
    readonly lateVsPlan: number;
    readonly approvalRate: number;
  };
  readonly monthlyProgress: readonly {
    readonly month: string;
    readonly submitted: number;
    readonly approved: number;
    readonly cumulativeApprovalRate: number;
  }[];
}

/** The fields of docs/data/fixtures/sd-synthetic-expected.json that the suite compares against. */
export interface SdSyntheticExpected {
  readonly reviewDays: { readonly rev0: number; readonly resubmission: number };
  readonly revisionStates: { readonly L: number; readonly S: number; readonly X: number };
  readonly latestStatusCounts: Readonly<Record<string, number>>;
  readonly kpis: MsSampleExpected['kpis'];
}

/** Request headers that make the API treat the caller as one of the four roles (the cookies of its session). */
export type RoleHeaders = Readonly<
  Record<'admin' | 'technicalManager' | 'engineer' | 'viewer', Readonly<Record<string, string>>>
>;

/** What the contract suite needs to know about the API under test. */
export interface ContractTarget {
  /** e.g. `http://localhost:4001/api`. */
  readonly baseUrl: string;
  /** How each role authenticates against this API. */
  readonly roles: RoleHeaders;
  /** The server clock the suite expects (the report date of the fixture numbers). */
  readonly reportDate: string;
  readonly expected: MsSampleExpected;
  readonly expectedShopDrawings: SdSyntheticExpected;
  /** A client with its own empty session (a browser that is not signed in yet). */
  readonly anonymous: () => HttpApiClient;
}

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

/** Request headers that make the API treat the caller as one of the four roles (mock: `x-mock-user`; live: a token). */
export type RoleHeaders = Readonly<
  Record<'admin' | 'technicalManager' | 'engineer' | 'viewer', Readonly<Record<string, string>>>
>;

/** What the contract suite needs to know about the API under test. */
export interface ContractTarget {
  /** e.g. `http://localhost:3000/api` for the mock in tests, or the real API's URL later. */
  readonly baseUrl: string;
  /** Awaited before each request (mock mode: wait for the worker). */
  readonly beforeRequest?: () => Promise<void>;
  /** How each role authenticates against this API. */
  readonly roles: RoleHeaders;
  /** The server clock the suite expects (the report date of the fixture numbers). */
  readonly reportDate: string;
  readonly expected: MsSampleExpected;
  /**
   * True when the API can change its configuration at run time (the mock's `POST /dev/config`). The real API reads
   * ALLOW_LOG_EDITS from its environment, so the kill-switch tests are skipped there (its own tests cover them).
   */
  readonly runtimeConfig: boolean;
  /** A client with its own empty session (a browser that is not signed in yet); default: no cookies at all. */
  readonly anonymous?: () => HttpApiClient;
}

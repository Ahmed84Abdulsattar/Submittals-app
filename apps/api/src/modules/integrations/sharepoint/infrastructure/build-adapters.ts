import type { SharePointConfig } from '../../../../platform/config';
import type { SharePointProbe } from '../application/check-connection.use-case';
import type { IntegrationStateStore, SharePointSignIn, SourceFilesPort } from '../application/ports';
import { SharePointDisabledError } from '../domain/errors';
import { EntraClient } from './graph/entra-client';
import { DeviceCodeSignIn } from './graph/device-code-sign-in';
import { GraphHttp, type AccessTokenProvider, type FetchLike } from './graph/graph-http';
import { GraphSharePointProbe } from './graph/graph-sharepoint-probe';
import { GraphSourceFilesAdapter } from './graph/graph-source-files.adapter';
import { AppTokenProvider, DelegatedTokenProvider } from './graph/token-providers';
import { AppModeSignIn, DisabledSignIn } from './no-sign-in';
import { TokenCipher } from './token-cipher';

export interface SharePointAdapters {
  /** Null when SHAREPOINT_ENABLED=false. */
  readonly graph: SourceFilesPort | null;
  readonly signIn: SharePointSignIn;
  /** The go-live connection check (D58); null when SHAREPOINT_ENABLED=false. */
  readonly probe: SharePointProbe | null;
}

type EnabledConfig = Extract<SharePointConfig, { enabled: true }>;

const probeOf = (config: EnabledConfig, tokens: AccessTokenProvider, http: GraphHttp): SharePointProbe =>
  new GraphSharePointProbe({ auth: config.auth, siteUrl: config.siteUrl, folders: config.folders }, tokens, http);

/** Builds the Graph adapter and the sign-in for the configured mode (ADR-0008 point 3). The only place that chooses. */
export function buildSharePointAdapters(
  config: SharePointConfig,
  state: IntegrationStateStore,
  fetcher: FetchLike,
): SharePointAdapters {
  if (!config.enabled) return { graph: null, signIn: new DisabledSignIn(), probe: null };
  const entra = new EntraClient(fetcher, config.tenantId, config.clientId, config.clientSecret);
  const watched = { siteUrl: config.siteUrl, folders: config.folders };
  if (config.auth === 'app') {
    const tokens = new AppTokenProvider(entra);
    const http = new GraphHttp(fetcher, tokens);
    return { graph: new GraphSourceFilesAdapter(watched, http), signIn: new AppModeSignIn(), probe: probeOf(config, tokens, http) };
  }
  if (config.tokenKey === null) throw new SharePointDisabledError();
  const tokens = new DelegatedTokenProvider(entra, state, new TokenCipher(config.tokenKey));
  const http = new GraphHttp(fetcher, tokens);
  return {
    graph: new GraphSourceFilesAdapter(watched, http),
    signIn: new DeviceCodeSignIn(entra, tokens),
    probe: probeOf(config, tokens, http),
  };
}

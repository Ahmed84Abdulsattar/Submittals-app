import { GraphRequestError } from '../../domain/errors';
import { isTimeout, type FetchLike } from './graph-http';

const LOGIN_ROOT = 'https://login.microsoftonline.com';
/** Longest wait for one token request, its answer included: a stalled connection must not hold a job for ever. */
export const ENTRA_TIMEOUT_MS = 30_000;
export const DELEGATED_SCOPE = 'Files.Read.All Sites.Read.All offline_access';
export const APP_SCOPE = 'https://graph.microsoft.com/.default';

export interface TokenGrant {
  readonly accessToken: string;
  readonly expiresInSeconds: number;
  /** Delegated flows only: the refresh token to keep (Entra rotates it on every refresh). */
  readonly refreshToken: string | null;
}

export interface DeviceCodeResponse {
  readonly deviceCode: string;
  readonly userCode: string;
  readonly verificationUri: string;
  readonly expiresInSeconds: number;
  readonly intervalSeconds: number;
  readonly message: string;
}

export type DevicePoll =
  | { readonly kind: 'granted'; readonly grant: TokenGrant }
  | { readonly kind: 'pending' | 'slow_down' | 'expired' | 'declined' };

interface TokenBody {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
}

interface DeviceBody {
  device_code?: string;
  user_code?: string;
  verification_uri?: string;
  expires_in?: number;
  interval?: number;
  message?: string;
}

const form = (fields: Record<string, string | null>): string =>
  new URLSearchParams(Object.entries(fields).filter((e): e is [string, string] => e[1] !== null)).toString();

/**
 * The Entra ID token endpoint of the tenant (`login.microsoftonline.com`): client credentials (app mode), device code
 * and refresh token (delegated mode). Secrets go in the request body only and never into an error message.
 */
export class EntraClient {
  constructor(
    private readonly fetcher: FetchLike,
    private readonly tenantId: string,
    private readonly clientId: string,
    private readonly clientSecret: string | null,
    private readonly timeoutMs: number = ENTRA_TIMEOUT_MS,
  ) {}

  clientCredentials(): Promise<TokenGrant> {
    return this.grant({ grant_type: 'client_credentials', scope: APP_SCOPE });
  }

  refresh(refreshToken: string): Promise<TokenGrant> {
    return this.grant({ grant_type: 'refresh_token', refresh_token: refreshToken, scope: DELEGATED_SCOPE });
  }

  async deviceCode(): Promise<DeviceCodeResponse> {
    const response = await this.post('devicecode', { client_id: this.clientId, scope: DELEGATED_SCOPE });
    if (!response.ok) throw new GraphRequestError(response.status, 'device code request');
    const body = (await response.json()) as DeviceBody;
    if (body.device_code === undefined || body.user_code === undefined || body.verification_uri === undefined) {
      throw new GraphRequestError(response.status, 'device code answer is incomplete');
    }
    return {
      deviceCode: body.device_code,
      userCode: body.user_code,
      verificationUri: body.verification_uri,
      expiresInSeconds: body.expires_in ?? 900,
      intervalSeconds: body.interval ?? 5,
      message: body.message ?? `Open ${body.verification_uri} and enter the code ${body.user_code}.`,
    };
  }

  async pollDeviceCode(deviceCode: string): Promise<DevicePoll> {
    const response = await this.post('token', {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: this.clientId,
      device_code: deviceCode,
      client_secret: this.clientSecret,
    });
    const body = (await response.json()) as TokenBody;
    if (response.ok) return { kind: 'granted', grant: toGrant(body, response.status) };
    if (body.error === 'authorization_pending') return { kind: 'pending' };
    if (body.error === 'slow_down') return { kind: 'slow_down' };
    if (body.error === 'expired_token') return { kind: 'expired' };
    if (body.error === 'authorization_declined' || body.error === 'access_denied') return { kind: 'declined' };
    throw new GraphRequestError(response.status, `device code sign-in (${body.error ?? 'unknown error'})`);
  }

  private async grant(fields: Record<string, string>): Promise<TokenGrant> {
    const response = await this.post('token', {
      ...fields,
      client_id: this.clientId,
      client_secret: this.clientSecret,
    });
    const body = (await response.json()) as TokenBody;
    if (!response.ok) throw new GraphRequestError(response.status, `token request (${body.error ?? 'unknown error'})`);
    return toGrant(body, response.status);
  }

  /** The answer is read whole under the request's timeout and handed back buffered (token answers are small). */
  private async post(path: string, fields: Record<string, string | null>): Promise<Response> {
    const url = `${LOGIN_ROOT}/${encodeURIComponent(this.tenantId)}/oauth2/v2.0/${path}`;
    try {
      const response = await this.fetcher(url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: form(fields),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const text = await response.text();
      return new Response(text === '' ? null : text, { status: response.status, headers: response.headers });
    } catch (error) {
      if (isTimeout(error)) throw new GraphRequestError(0, `${path} request timed out`, 'TIMEOUT');
      throw error;
    }
  }
}

function toGrant(body: TokenBody, status: number): TokenGrant {
  if (body.access_token === undefined) throw new GraphRequestError(status, 'token answer has no access token');
  return {
    accessToken: body.access_token,
    expiresInSeconds: body.expires_in ?? 3600,
    refreshToken: body.refresh_token ?? null,
  };
}

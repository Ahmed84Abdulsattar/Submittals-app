import { SharePointSignInRequiredError } from '../../domain/errors';
import type { IntegrationStateStore } from '../../application/ports';
import type { TokenCipher } from '../token-cipher';
import type { EntraClient, TokenGrant } from './entra-client';
import type { AccessTokenProvider } from './graph-http';

export const REFRESH_TOKEN_KEY = 'sharepoint.delegated-token';
/** Renew this long before the access token expires. */
const SKEW_MS = 60_000;

/** Keeps one access token until shortly before it expires. */
abstract class CachingProvider implements AccessTokenProvider {
  private cached: { readonly token: string; readonly expiresAt: number } | null = null;

  constructor(protected readonly now: () => number) {}

  async accessToken(): Promise<string> {
    if (this.cached !== null && this.cached.expiresAt - SKEW_MS > this.now()) return this.cached.token;
    const grant = await this.obtain();
    this.cached = { token: grant.accessToken, expiresAt: this.now() + grant.expiresInSeconds * 1000 };
    return grant.accessToken;
  }

  protected abstract obtain(): Promise<TokenGrant>;
}

/** `SHAREPOINT_AUTH=app`: client credentials with the Sites.Selected application permission (production). */
export class AppTokenProvider extends CachingProvider {
  constructor(
    private readonly entra: EntraClient,
    now: () => number = Date.now,
  ) {
    super(now);
  }

  protected obtain(): Promise<TokenGrant> {
    return this.entra.clientCredentials();
  }
}

/** `SHAREPOINT_AUTH=delegated`: the refresh token from the one-time device-code sign-in, stored encrypted. */
export class DelegatedTokenProvider extends CachingProvider {
  constructor(
    private readonly entra: EntraClient,
    private readonly state: IntegrationStateStore,
    private readonly cipher: TokenCipher,
    now: () => number = Date.now,
  ) {
    super(now);
  }

  async hasRefreshToken(): Promise<boolean> {
    return (await this.state.get(REFRESH_TOKEN_KEY)) !== null;
  }

  async store(refreshToken: string): Promise<void> {
    await this.state.set(REFRESH_TOKEN_KEY, this.cipher.encrypt(refreshToken));
  }

  protected async obtain(): Promise<TokenGrant> {
    const sealed = await this.state.get(REFRESH_TOKEN_KEY);
    if (sealed === null) throw new SharePointSignInRequiredError();
    const grant = await this.entra.refresh(this.cipher.decrypt(sealed));
    // Entra rotates refresh tokens: keep the new one, or the next refresh fails.
    if (grant.refreshToken !== null) await this.store(grant.refreshToken);
    return grant;
  }
}

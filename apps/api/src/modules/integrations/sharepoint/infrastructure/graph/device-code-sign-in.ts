import type { DeviceCodeChallenge, SharePointSignIn, SignInStatus } from '../../application/ports';
import { GraphRequestError } from '../../domain/errors';
import type { DeviceCodeResponse, EntraClient } from './entra-client';
import type { DelegatedTokenProvider } from './token-providers';

type Flow =
  | { readonly state: 'PENDING'; readonly response: DeviceCodeResponse; readonly expiresAt: number }
  | { readonly state: 'EXPIRED' | 'FAILED' };

export type Scheduler = (task: () => void, delayMs: number) => void;

const defaultScheduler: Scheduler = (task, delayMs) => {
  setTimeout(task, delayMs).unref();
};

const challengeOf = (response: DeviceCodeResponse): DeviceCodeChallenge => ({
  userCode: response.userCode,
  verificationUri: response.verificationUri,
  expiresInSeconds: response.expiresInSeconds,
  message: response.message,
});

/**
 * `SHAREPOINT_AUTH=delegated`: the device-code sign-in of ADR-0008. An admin starts it, signs in at the Microsoft
 * page with the code, and this keeps asking Entra until it is granted; the refresh token is then stored encrypted.
 * The flow state is in memory (the API process); the durable result is the stored token.
 */
export class DeviceCodeSignIn implements SharePointSignIn {
  private flow: Flow | null = null;

  constructor(
    private readonly entra: EntraClient,
    private readonly tokens: DelegatedTokenProvider,
    private readonly schedule: Scheduler = defaultScheduler,
    private readonly now: () => number = Date.now,
  ) {}

  async start(): Promise<DeviceCodeChallenge> {
    const response = await this.entra.deviceCode();
    this.flow = { state: 'PENDING', response, expiresAt: this.now() + response.expiresInSeconds * 1000 };
    this.schedule(() => void this.pollOnce(), response.intervalSeconds * 1000);
    return challengeOf(response);
  }

  async status(): Promise<SignInStatus> {
    const flow = this.flow;
    if (flow?.state === 'PENDING') return { state: 'PENDING', challenge: challengeOf(flow.response) };
    if (await this.tokens.hasRefreshToken()) return { state: 'SIGNED_IN', challenge: null };
    return { state: flow?.state ?? 'SIGNED_OUT', challenge: null };
  }

  /** One question to Entra; reschedules itself while the user has not finished. Public so tests can drive it. */
  async pollOnce(): Promise<void> {
    const flow = this.flow;
    if (flow?.state !== 'PENDING') return;
    if (this.now() >= flow.expiresAt) {
      this.flow = { state: 'EXPIRED' };
      return;
    }
    try {
      const result = await this.entra.pollDeviceCode(flow.response.deviceCode);
      if (result.kind === 'granted') return this.complete(result.grant.refreshToken);
      if (result.kind === 'expired') this.flow = { state: 'EXPIRED' };
      else if (result.kind === 'declined') this.flow = { state: 'FAILED' };
      else this.schedule(() => void this.pollOnce(), flow.response.intervalSeconds * (result.kind === 'slow_down' ? 2000 : 1000));
    } catch (error) {
      this.flow = { state: 'FAILED' };
      if (!(error instanceof GraphRequestError)) throw error;
    }
  }

  private async complete(refreshToken: string | null): Promise<void> {
    if (refreshToken === null) {
      this.flow = { state: 'FAILED' };
      return;
    }
    await this.tokens.store(refreshToken);
    this.flow = null;
  }
}

import type { DeviceCodeChallenge, SharePointSignIn, SignInStatus } from '../application/ports';
import { SharePointDisabledError, SignInNotRequiredError } from '../domain/errors';

/** `SHAREPOINT_AUTH=app`: application permissions, nobody signs in. */
export class AppModeSignIn implements SharePointSignIn {
  start(): Promise<DeviceCodeChallenge> {
    return Promise.reject(new SignInNotRequiredError());
  }

  status(): Promise<SignInStatus> {
    return Promise.resolve({ state: 'NOT_REQUIRED', challenge: null });
  }
}

/** `SHAREPOINT_ENABLED=false`. */
export class DisabledSignIn implements SharePointSignIn {
  start(): Promise<DeviceCodeChallenge> {
    return Promise.reject(new SharePointDisabledError());
  }

  status(): Promise<SignInStatus> {
    return Promise.resolve({ state: 'NOT_REQUIRED', challenge: null });
  }
}

import { apiProxyTarget, isLiveMode, type WebEnv } from './web-env';

/** Start-up check of the web server: a live server must know where the API is (throws WebConfigError). */
export function checkRuntimeConfig(env: WebEnv): void {
  if (isLiveMode(env)) apiProxyTarget(env);
}

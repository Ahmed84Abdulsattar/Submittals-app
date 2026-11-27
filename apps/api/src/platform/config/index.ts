import type { AppConfig } from './app-config';
import { loadConfig } from './load-config';

export type { AppConfig, SharePointConfig } from './app-config';
export { APP_CONFIG, AppConfigModule } from './config.module';
export { ConfigValidationError, loadConfig } from './load-config';

/** The only place in apps/api that reads process.env (ESLint `no-restricted-properties`). */
export const loadConfigFromProcess = (): AppConfig => loadConfig(process.env);

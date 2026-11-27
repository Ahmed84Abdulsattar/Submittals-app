import { ConfigValidationError, loadConfigFromProcess, type AppConfig } from './platform/config';

/** Exit code when the environment is invalid: the process must not start half-configured. */
const EXIT_CONFIG = 78;

/**
 * Loads and validates the configuration before Nest starts. An invalid .env prints every problem (variable names,
 * never values) and exits; any other startup failure is printed and exits with 1.
 */
export const runEntryPoint = (name: string, start: (config: AppConfig) => Promise<void>): void => {
  let config: AppConfig;
  try {
    config = loadConfigFromProcess();
  } catch (error) {
    if (!(error instanceof ConfigValidationError)) throw error;
    console.error(`[${name}] ${error.message}`);
    process.exit(EXIT_CONFIG);
  }
  start(config).catch((error: unknown) => {
    console.error(`[${name}] failed to start`, error);
    process.exit(1);
  });
};

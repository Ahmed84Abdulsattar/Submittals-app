import { toAppConfig, type AppConfig } from './app-config';
import { crossFieldIssues, type ConfigIssue } from './env.rules';
import { envSchema } from './env.schema';

/** Startup failure: lists every invalid variable at once. Messages name variables, never their values. */
export class ConfigValidationError extends Error {
  constructor(readonly issues: readonly ConfigIssue[]) {
    super(
      `Invalid configuration (see .env.example):\n${issues
        .map((i) => `  - ${i.variable}: ${i.message}`)
        .join('\n')}`,
    );
    this.name = 'ConfigValidationError';
  }
}

type RawEnv = Readonly<Record<string, string | undefined>>;

/** Validates the raw environment (Zod per variable, then cross-field rules) and builds the typed config. */
export const loadConfig = (raw: RawEnv): AppConfig => {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConfigValidationError(
      parsed.error.issues.map((issue) => ({
        variable: String(issue.path[0] ?? '(env)'),
        message: issue.message,
      })),
    );
  }
  const issues = crossFieldIssues(parsed.data);
  if (issues.length > 0) throw new ConfigValidationError(issues);
  return Object.freeze(toAppConfig(parsed.data));
};

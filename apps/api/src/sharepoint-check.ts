import { commandLineSharePointCheck, type CheckStep } from './modules/integrations/sharepoint';
import { ConfigValidationError, loadConfigFromProcess, type AppConfig } from './platform/config';

/**
 * `node dist/sharepoint-check.js` (D58 go-live): checks the SharePoint connection in app mode with the container's
 * configuration: token -> site -> library -> the SD, MS and As Built folders with file counts. Read-only. Exit code 0
 * when every step passed, 1 when one failed, 78 when the configuration itself is invalid. Prints no secret.
 */
const label = (step: CheckStep): string => (step.logType === undefined ? step.step : `${step.step} ${step.logType}`);

async function main(): Promise<number> {
  let config: AppConfig;
  try {
    config = loadConfigFromProcess();
  } catch (error) {
    if (!(error instanceof ConfigValidationError)) throw error;
    console.error(error.message);
    return 78;
  }
  const check = commandLineSharePointCheck(config.sharepoint);
  if ('refused' in check) {
    console.error(check.refused);
    return 1;
  }
  const report = await check.execute();
  for (const step of report.steps) console.log(`${step.status.toUpperCase().padEnd(7)} ${label(step).padEnd(10)} ${step.detail}`);
  console.log(report.ok ? 'SharePoint connection OK.' : 'SharePoint connection check FAILED.');
  return report.ok ? 0 : 1;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error('Check failed:', error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  },
);

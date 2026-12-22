/** D55: URL view state written in the browser (no server round trip) and what stays on screen while a switch loads. */
export { afterPaint } from './after-paint';
export { Refreshing } from './refreshing';
export { hrefOf, pushUrl, replaceUrl } from './url-state';
export { useKept, type Kept } from './use-kept';
export {
  OPEN_PARAM,
  UPDATES_PERIOD_PARAM,
  correctionsHref,
  fileHref,
  filesHref,
  monthEndHref,
  progressHref,
  projectCodeOf,
  projectHref,
  projectSettingsHref,
  registerHref,
  subcontractorHref,
  subcontractorsHref,
  updatesHref,
  uploadHref,
  withProjectHref,
} from './routes';
export type { RegisterLink, SubcontractorView } from './routes';

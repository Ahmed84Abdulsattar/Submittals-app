/**
 * The Upload Excel panel (D30, D31): drop zone -> live scan (Reading the workbook, Format, Log type, Project, Counts)
 * -> manifest (To add / change / remove, Held for review) -> Import -> Import finished. The demo reads the bundled
 * sample content; a file the user picks only lends its name (it is never opened).
 */
import { h, icon } from '../../core/dom';
import { count, LOG_LABELS } from '../../core/format';
import { navigate } from '../../core/router';
import { store } from '../../core/store';
import { button, openDialog, toast } from '../../ui';
import { strip } from './common';
import { applySampleImport, planSampleImport, SAMPLE_FILE_NAME, type ImportPlan } from './import-sample';

const STEP_MS = 420;
const reduced = (): boolean => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

interface Flow {
  readonly body: HTMLElement;
  readonly actions: HTMLElement;
  close: () => void;
  timers: number[];
}

function dropZone(flow: Flow): void {
  const input = h('input', { type: 'file', accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', class: 'sr-only', tabindex: '-1', 'aria-hidden': 'true' });
  const error = h('p', { class: 'field-error', role: 'alert', hidden: true });
  const pick = (file: File | undefined) => {
    if (file === undefined) return;
    if (!/\.xlsx$/i.test(file.name)) {
      error.hidden = false;
      error.textContent = 'This is not an .xlsx file. Save the log as an Excel workbook (.xlsx) and try again.';
      return;
    }
    scan(flow, file.name, true);
  };
  input.addEventListener('change', () => pick(input.files?.[0]));
  const zone = h('div', { class: 'b-drop', role: 'group', 'aria-label': 'Drop zone for an Excel log' },
    icon('import', 28),
    h('p', { class: 'b-drop-title' }, 'Drop an Excel log here'),
    h('div', { class: 'b-drop-actions' },
      button('Use the sample Excel file', { variant: 'primary', icon: 'file', onClick: () => scan(flow, SAMPLE_FILE_NAME, false) }),
      button('Choose a file', { icon: 'folder', onClick: () => input.click() })),
    h('p', { class: 'b-sub' }, '.xlsx only. Files uploaded here are not copied to SharePoint.'),
    h('p', { class: 'b-sub' }, 'Sample: the file is not opened; the bundled sample log is read instead.'),
    input, error);
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('is-over'); pick(e.dataTransfer?.files[0]); });
  flow.body.replaceChildren(zone);
  flow.actions.replaceChildren(button('Cancel', { onClick: () => flow.close() }));
  zone.querySelector<HTMLElement>('button')?.focus();
}

interface Stage { readonly label: string; readonly value: string }

function stagesOf(plan: ImportPlan): Stage[] {
  return [
    { label: 'Reading the workbook', value: `${plan.sheets.length} sheets · using ${plan.sheets.find((s) => s.used)?.name ?? '–'}` },
    { label: 'Format', value: 'Unified template' },
    { label: 'Log type', value: LOG_LABELS[plan.logType] },
    { label: 'Project', value: `${plan.project.code} ${plan.project.name}` },
    { label: 'Counting submittals', value: `${count(plan.toAdd.length + plan.toChange.length)} to import` },
  ];
}

function scan(flow: Flow, fileName: string, picked: boolean): void {
  const plan = planSampleImport(fileName);
  if (plan === null) {
    flow.body.replaceChildren(h('p', { class: 'field-error', role: 'alert' }, 'There is no project with a Shop Drawing log in the sample data. Use "Reset sample data" and try again.'));
    return;
  }
  const stages = stagesOf(plan);
  const rows = stages.map((s) => h('li', { class: 'b-scan-row', dataset: { state: 'waiting' } },
    h('span', { class: 'b-scan-mark', 'aria-hidden': 'true' }), h('span', { class: 'b-scan-label' }, s.label), h('span', { class: 'b-scan-value' }, '…')));
  const status = h('p', { role: 'status', class: 'sr-only' }, 'Reading your file…');
  const list = h('section', { class: 'b-scan', 'aria-label': 'Reading the file' }, status, h('ol', null, rows), h('span', { class: 'b-scan-line', 'aria-hidden': 'true' }));
  flow.body.replaceChildren(h('p', { class: 'b-file-chip' }, icon('file', 16), fileName, picked ? h('span', { class: 'b-sub' }, ' · sample content') : null), list);
  flow.actions.replaceChildren(button('Cancel', { onClick: () => flow.close() }));
  const step = reduced() ? 0 : STEP_MS;
  stages.forEach((s, i) => {
    flow.timers.push(window.setTimeout(() => {
      rows[i]?.setAttribute('data-state', 'active');
      rows[i - 1]?.setAttribute('data-state', 'done');
      const prev = rows[i - 1]?.querySelector('.b-scan-value');
      if (prev) prev.textContent = stages[i - 1]?.value ?? '';
    }, step * i));
  });
  flow.timers.push(window.setTimeout(() => {
    const last = rows[rows.length - 1];
    last?.setAttribute('data-state', 'done');
    const v = last?.querySelector('.b-scan-value');
    if (v) v.textContent = stages[stages.length - 1]?.value ?? '';
    list.classList.add('is-done');
    status.textContent = 'File read';
    flow.timers.push(window.setTimeout(() => manifest(flow, plan, list), step));
  }, step * stages.length));
}

function manifest(flow: Flow, plan: ImportPlan, scanList: HTMLElement): void {
  const n = plan.toAdd.length + plan.toChange.length;
  const numbers = h('div', { class: 'b-manifest-numbers', 'aria-label': 'What will be imported' },
    [['To add', plan.toAdd.length], ['To change', plan.toChange.length], ['To remove', 0]].map(([label, v]) =>
      h('div', { class: 'b-did' }, h('span', { class: 'b-did-n' }, count(v as number)), h('span', { class: 'b-did-l' }, label as string))));
  const held = h('div', { class: 'b-held' },
    h('p', null, h('strong', null, `Held for review ${count(plan.held.length)}`), ' · ', `${count(plan.rowsRead)} rows read`),
    h('p', { class: 'b-sub' }, 'Imported for review: not counted until an administrator accepts them.'));
  flow.body.replaceChildren(
    h('h3', { class: 'b-overline' }, 'What the file contains'),
    strip([['Format', 'Unified template'], ['Log type', LOG_LABELS[plan.logType]], ['Project', `${plan.project.code} ${plan.project.name} · existing project`]], 'Detected in the file'),
    h('p', { class: 'b-sub' }, 'Read from cell C4. To import into another project, correct C4 and upload the file again.'),
    h('h3', { class: 'b-overline' }, 'What will be imported'),
    numbers, held,
    h('details', { class: 'b-scan-details' }, h('summary', null, 'How the file was read'), scanList));
  const go = button(`Import ${count(n)} submittal${n === 1 ? '' : 's'}`, { variant: 'primary', icon: 'import', onClick: () => run(flow, plan) });
  flow.actions.replaceChildren(button('Cancel', { onClick: () => flow.close() }), go);
  go.focus();
}

function run(flow: Flow, plan: ImportPlan): void {
  flow.body.replaceChildren(h('p', { class: 'b-running', role: 'status' }, h('span', { class: 'b-spinner', 'aria-hidden': 'true' }), 'Importing…'));
  flow.actions.replaceChildren();
  flow.timers.push(window.setTimeout(() => {
    const { projectId } = applySampleImport(plan);
    const label = `${plan.project.code} ${plan.project.name}`;
    const n = plan.toAdd.length + plan.toChange.length;
    flow.body.replaceChildren(h('section', { class: 'b-done', role: 'status', 'aria-live': 'polite' },
      h('span', { class: 'b-done-mark' }, icon('check', 24)),
      h('div', null, h('h3', { class: 'b-done-title' }, 'Import finished'), h('p', null, `${count(n)} submittals imported into ${label}.`),
        h('p', { class: 'b-sub' }, 'The new rows are on the dashboards and in the register now; the file shows "In use" on Files.'))));
    const open = (path: string) => () => { flow.close(); store.setView({ projectId, logType: plan.logType }); navigate(path, path === 'register' ? { project: projectId, log: plan.logType } : undefined); };
    flow.actions.replaceChildren(
      button('Upload another file', { variant: 'ghost', icon: 'import', onClick: () => dropZone(flow) }),
      button('Open dashboard', { icon: 'dashboard', onClick: open(`dashboard/${projectId}`) }),
      button('Open register', { variant: 'primary', icon: 'register', onClick: open('register') }));
    flow.actions.querySelector<HTMLElement>('.btn-primary')?.focus();
    toast(`Import finished: ${label}`);
  }, reduced() ? 0 : 700));
}

/** Opens the Upload Excel panel. */
export function openUpload(): void {
  const body = h('div', { class: 'b-upload' });
  const actions = h('div', { class: 'b-upload-actions' });
  const flow: Flow = { body, actions, close: () => undefined, timers: [] };
  const dlg = openDialog({
    title: 'Upload Excel',
    body: [h('p', { class: 'b-sub' }, 'Drop a Shop Drawing, Material or As Built log. The app reads the project and the format from the file.'), body],
    actions: () => actions,
  });
  flow.close = () => { for (const t of flow.timers) window.clearTimeout(t); dlg.close(); };
  dropZone(flow);
}

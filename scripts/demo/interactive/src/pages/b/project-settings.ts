/**
 * One project's settings (admin): status action, read-only details (the rules the project is read with), the
 * project photo with a Change photo dialog (local image via FileReader, Save / Cancel), members, its files and its
 * rows to review.
 */
import { h, icon } from '../../core/dom';
import type { DemoProject } from '../../core/data';
import { count } from '../../core/format';
import { projectById } from '../../core/kpi';
import { hrefOf, navigate, type PageContext } from '../../core/router';
import { store } from '../../core/store';
import { button, card, emptyState, facts, openDialog, projectArt, toast } from '../../ui';
import { backLink, live } from './common';
import { filesTable } from './files';
import { allFiles, type Decision } from './files-data';
import { projectStatusPill, statusAction } from './project-status';
import { reviewPanel } from './review-rows';

const MAX_SIDE = 1200;

/** Reads a local image and returns it downscaled as a JPEG data URL (keeps the sample data small). */
function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode'));
      img.onload = () => {
        const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function bannerPreview(p: Pick<DemoProject, 'code' | 'name' | 'photo'>): HTMLElement {
  return h('div', { class: 'b-photo-preview ui-on-dark' }, projectArt(p),
    h('div', { class: 'b-photo-text' }, h('span', { class: 'overline-tag' }, `Project ${p.code}`), h('strong', null, p.name)));
}

function photoDialog(p: DemoProject): void {
  let next: string | null = p.photo;
  const preview = h('div', { class: 'b-photo-slot' }, bannerPreview(p));
  const note = h('p', { class: 'b-sub', 'aria-live': 'polite' }, 'Choose a JPG, PNG or WebP photo. Nothing changes until you save.');
  const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'sr-only', tabindex: '-1', 'aria-hidden': 'true' });
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { note.textContent = 'Choose a JPG, PNG or WebP photo.'; return; }
    note.textContent = 'Reading the photo…';
    readImage(file).then((url) => {
      next = url;
      preview.replaceChildren(bannerPreview({ ...p, photo: url }));
      note.textContent = `${file.name} · not saved yet.`;
    }).catch(() => { note.textContent = 'The photo could not be read. Try another file.'; });
  });
  const remove = button('Remove photo', { variant: 'ghost', icon: 'trash', size: 'sm', onClick: () => {
    next = null;
    preview.replaceChildren(bannerPreview({ ...p, photo: null }));
    note.textContent = 'The photo will be removed when you save.';
  } });
  openDialog({
    title: 'Project photo',
    body: [preview, h('div', { class: 'b-photo-tools' }, button('Choose a photo', { icon: 'image', onClick: () => input.click() }), p.photo ? remove : null), note, input],
    actions: (close) => [
      button('Cancel', { onClick: close }),
      button('Save', { variant: 'primary', onClick: () => {
        const changed = next !== p.photo;
        if (changed) store.update((d) => { const t = d.projects.find((x) => x.id === p.id); if (t) t.photo = next; });
        close();
        toast(!changed ? 'Nothing changed' : next === null ? 'Photo removed' : 'Photo saved', changed ? 'ok' : 'info');
      } }),
    ],
  });
}

function detailsCard(p: DemoProject): HTMLElement {
  return card({
    title: 'Details',
    subtitle: 'The name and the rules this project is read with. Read-only in this sample.',
    body: facts([
      ['Name', p.name],
      ['Project Code', p.code],
      ['Client', p.client ?? '–'],
      ['Consultant', p.consultant ?? '–'],
      ['Main contractor', p.mainContractor ?? '–'],
      ['Review days, first submission', count(p.reviewDays.rev0)],
      ['Review days, resubmission', count(p.reviewDays.resubmission)],
      ['Rejection target', `${Math.round(p.rejectionTarget * 100)}%`],
    ]),
  });
}

function membersCard(p: DemoProject): HTMLElement {
  const members = store.data.users.filter((u) => u.role !== 'ADMIN' && u.projectIds.includes(p.id));
  return card({
    title: 'Members',
    subtitle: 'People who can see this project. Administrators always can.',
    body: members.length === 0
      ? h('p', { class: 'b-sub' }, 'Only administrators can see this project.')
      : h('ul', { class: 'b-members' }, members.map((u) => h('li', null, icon('user', 16), h('span', null, u.name), h('span', { class: 'b-sub' }, u.email)))),
  });
}

export function renderProjectSettings(ctx: PageContext, id: string): void {
  const state = { tab: 'PENDING' as Decision, selected: new Set<string>() };
  let redraw = (): void => undefined;
  redraw = live(ctx, () => {
    const back = backLink(hrefOf('projects'), 'All projects');
    const p = projectById(decodeURIComponent(id));
    if (p === undefined) return [back, emptyState({ title: 'This project does not exist', text: 'Check the project code in the address.', icon: 'layers' })];
    const files = allFiles().filter((f) => f.project.id === p.id);
    return [
      back,
      h('header', { class: 'page-head' },
        h('div', { class: 'page-head-text' },
          h('h1', { class: 'page-title b-title-row' }, p.name, projectStatusPill(p.status)),
          h('p', { class: 'page-lead' }, `${p.code} · Times in UTC`),
          h('p', { class: 'b-sub' }, 'The project is found from the Project Code inside the file.')),
        h('div', { class: 'page-head-actions' }, statusAction(p),
          button('Upload a file for this project', { variant: 'primary', icon: 'import', onClick: () => navigate('import', { upload: '1' }) }))),
      detailsCard(p),
      card({
        title: 'Project photo',
        subtitle: 'Shown on the project dashboard banner, the portfolio mosaic and next to the project name.',
        body: [bannerPreview(p), h('div', { class: 'b-photo-tools' }, h('span', { class: 'b-sub' }, p.photo ? 'Your photo (kept in this browser)' : 'Generated sample image'),
          button(p.photo ? 'Change photo' : 'Add photo', { icon: 'image', size: 'sm', onClick: () => photoDialog(p) }))],
      }),
      membersCard(p),
      card({ title: 'Files of this project', flush: false, body: filesTable(files, 'grouped', false) }),
      card({ title: 'Rows to review', subtitle: 'Rows to review are not counted until you accept them. Rows without a Submittal Ref. No. are always skipped.', body: reviewPanel({ projectId: p.id }, state, () => redraw()) }),
    ];
  });
}

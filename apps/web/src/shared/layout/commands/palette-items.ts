import { createElement } from 'react';
import { LOG_TYPES, STATUS_CODES, type FileSummary, type ProjectImage, type Submittal } from '@innovo/contracts';
import { ProjectThumb, type CommandGroup, type CommandItem, type TokenVocabulary } from '@innovo/ui';
import type { NavItem } from '../nav-items';
import { navLabel } from '../nav-items';
import { GO_TO_KEYS } from './go-to';
import { commandMessages as m } from './messages';

/** What the palette needs of a project (the list endpoint's summary has more). */
export interface PaletteProject {
  id: string;
  code: string;
  name: string;
  /** D43: its photo thumbnail leads the row (the brand-ring tile with the code when null or absent). */
  image?: ProjectImage | null;
}

/** The project's thumbnail, decorative (the code and name follow it). Built here so this file stays plain .ts. */
const thumbOf = ({ code, image }: PaletteProject) =>
  createElement(ProjectThumb, {
    photoUrl: image?.thumbUrl ?? null,
    ...(image ? { focal: { x: image.focalX * 100, y: image.focalY * 100 } } : {}),
    code,
    size: 'sm',
  });

export type PaletteAction = 'upload' | 'sign-out' | 'shortcuts';

/** Sections in display order (v4 §14.5). Submittals come from the server search as they are. */
export const PALETTE_GROUPS: readonly CommandGroup[] = [
  { id: 'pages', label: m.groups.pages, showWhenEmpty: true },
  { id: 'projects', label: m.groups.projects, limit: 6 },
  { id: 'submittals', label: m.groups.submittals, prefiltered: true, limit: 6 },
  { id: 'files', label: m.groups.files, limit: 5 },
  { id: 'actions', label: m.groups.actions, showWhenEmpty: true },
];

/** The sections, saying so when the files are only the newest of more (GET /files has no search). */
export const paletteGroups = (newestFiles: number | null): readonly CommandGroup[] =>
  newestFiles === null ? PALETTE_GROUPS : PALETTE_GROUPS.map((g) => (g.id === 'files' ? { ...g, label: m.groups.newestFiles(newestFiles) } : g));

/** Where each item goes, or which shell action it runs. Kept beside the items (CommandItem has no href). */
export type PaletteTarget = { href: string } | { action: PaletteAction };
export type PaletteTargets = ReadonlyMap<string, PaletteTarget>;

export interface PaletteData {
  items: CommandItem[];
  targets: Map<string, PaletteTarget>;
}

const keyOf = (href: string) => Object.entries(GO_TO_KEYS).find(([, h]) => h === href)?.[0];

function add(data: PaletteData, item: CommandItem, target: PaletteTarget): void {
  data.items.push(item);
  data.targets.set(item.id, target);
}

export function addPages(data: PaletteData, pages: readonly NavItem[]): void {
  pages.forEach((page) => {
    const key = keyOf(page.href);
    add(
      data,
      {
        id: `page:${page.href}`,
        group: 'pages',
        label: navLabel(page),
        icon: page.icon,
        ...(key ? { shortcut: `g ${key}` } : {}),
      },
      { href: page.href },
    );
  });
}

/** Project actions on Tab: Register, Progress and (admins) Settings. */
export const projectActionHref = (project: PaletteProject, action: string): string | null => {
  const params = new URLSearchParams({ project: project.id }).toString();
  if (action === 'register') return `/submittals?${params}`;
  if (action === 'progress') return `/progress?${params}`;
  if (action === 'settings') return `/projects/${encodeURIComponent(project.code)}/settings`;
  return null;
};

export function addProjects(data: PaletteData, projects: readonly PaletteProject[], admin: boolean): void {
  projects.forEach((p) => {
    const actions = [
      { id: 'register', label: m.projectActions.register, icon: 'register' as const },
      { id: 'progress', label: m.projectActions.progress, icon: 'progress' as const },
      ...(admin
        ? [{ id: 'settings', label: m.projectActions.settings, icon: 'layers' as const }]
        : []),
    ];
    const item: CommandItem = {
      id: `project:${p.id}`,
      group: 'projects',
      label: `${p.code} ${p.name}`,
      leading: thumbOf(p),
      keywords: [p.code],
      facets: { project: p.code },
      actions,
    };
    add(data, item, { href: `/projects/${encodeURIComponent(p.code)}` });
  });
}

export function addFiles(data: PaletteData, files: readonly FileSummary[]): void {
  files.forEach((f) => {
    const item: CommandItem = {
      id: `file:${f.id}`,
      group: 'files',
      label: f.fileName,
      detail: `${f.project.code} · ${m.logTypes[f.logType]}`,
      facets: { project: f.project.code, log: f.logType },
    };
    add(data, item, { href: `/import/files/${encodeURIComponent(f.id)}` });
  });
}

/** A submittal opens in its project's register on its own log with the drawer open (`?project=&logType=&open=`, D40). */
export function addSubmittals(
  data: PaletteData,
  rows: readonly Submittal[],
  codeOf: (projectId: string) => string,
): void {
  rows.forEach((s) => {
    const params = new URLSearchParams({ project: s.projectId, logType: s.logType, open: s.id });
    const detail = [codeOf(s.projectId), m.logTypes[s.logType], s.status ?? m.noStatus].filter(Boolean).join(' · ');
    add(
      data,
      {
        id: `submittal:${s.id}`,
        group: 'submittals',
        label: `${s.submittalRef} R${s.rev}`,
        detail,
      },
      { href: `/submittals?${params.toString()}` },
    );
  });
}

export function addActions(data: PaletteData, options: { canUpload: boolean }): void {
  if (options.canUpload)
    add(
      data,
      { id: 'action:upload', group: 'actions', label: m.actions.upload, icon: 'import' },
      { action: 'upload' },
    );
  add(
    data,
    { id: 'action:shortcuts', group: 'actions', label: m.actions.shortcuts, shortcut: '?' },
    { action: 'shortcuts' },
  );
  add(
    data,
    { id: 'action:sign-out', group: 'actions', label: m.actions.signOut },
    { action: 'sign-out' },
  );
}

/** Project codes, log codes and status letters become chips ("i128 AB C facade"). */
export function vocabulary(projects: readonly PaletteProject[]): TokenVocabulary[] {
  return [
    { kind: 'project', label: m.tokens.project, values: projects.map((p) => ({ value: p.code })) },
    {
      kind: 'log',
      label: m.tokens.log,
      values: LOG_TYPES.map((value) => ({ value, label: m.logTypes[value] })),
      caseSensitive: true,
    },
    {
      kind: 'status',
      label: m.tokens.status,
      values: STATUS_CODES.map((c) => ({ value: c })),
      caseSensitive: true,
    },
  ];
}

/** Where the "Upload Excel" action goes: the Import hub opens its upload dialog from this parameter. */
export const UPLOAD_HREF = '/import?upload=1';

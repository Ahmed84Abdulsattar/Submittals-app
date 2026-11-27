/**
 * App shell: brand canvas, dark glass side panel (no scrollbar, no Search item), phone top bar with an off-canvas
 * menu, theme switch, "Sample data · not live" pill and the page outlet.
 */
import logoWhite from '../../../../docs/branding/logo/innovo-white.svg';
import { h, icon } from './core/dom';
import type { IconName } from './core/icons';
import type { Route } from './core/router';
import { store } from './core/store';
import { button, openDialog, pill, toast } from './ui';

interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: IconName;
}

const NAV: readonly { readonly group: string; readonly items: readonly NavItem[] }[] = [
  { group: 'Overview', items: [
    { path: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { path: 'progress', label: 'Progress', icon: 'progress' },
  ] },
  { group: 'Logs', items: [
    { path: 'register', label: 'Register', icon: 'register' },
    { path: 'subcontractors', label: 'Subcontractors', icon: 'subcontractors' },
    { path: 'issues', label: 'Issues', icon: 'issues' },
    { path: 'lessons', label: 'Lessons learned', icon: 'lessons' },
  ] },
  { group: 'Data', items: [
    { path: 'import', label: 'Import', icon: 'import' },
    { path: 'files', label: 'Files', icon: 'table' },
  ] },
  { group: 'Admin', items: [
    { path: 'users', label: 'Users', icon: 'users' },
    { path: 'projects', label: 'Projects', icon: 'layers' },
  ] },
];

function logo(): HTMLElement {
  const el = h('span', { class: 'logo', role: 'img', 'aria-label': 'Innovo' });
  // Static brand asset from the repo (docs/branding/logo), inlined at build time: not data.
  el.innerHTML = logoWhite;
  el.querySelector('svg')?.setAttribute('aria-hidden', 'true');
  return el;
}

function applyTheme(): void {
  document.documentElement.setAttribute('data-theme', store.view.theme);
}

function themeButton(): HTMLButtonElement {
  const btn = h('button', { type: 'button', class: 'nav-link nav-action' });
  const paint = () => {
    const dark = store.view.theme === 'dark';
    btn.replaceChildren(icon(dark ? 'sun' : 'moon', 20), h('span', { class: 'nav-text' }, dark ? 'Switch to light theme' : 'Switch to dark theme'));
    btn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  };
  btn.addEventListener('click', () => store.setView({ theme: store.view.theme === 'dark' ? 'light' : 'dark' }));
  store.on((kind) => { if (kind === 'view') paint(); });
  paint();
  return btn;
}

function resetData(): void {
  openDialog({
    title: 'Reset the sample data?',
    body: h('p', null, 'Every change made in this demo (issues, lessons, users, project approvals) goes back to the original sample data.'),
    actions: (close) => [
      button('Cancel', { onClick: close }),
      button('Reset', { variant: 'primary', icon: 'refresh', onClick: () => { store.reset(); close(); toast('Sample data restored'); } }),
    ],
  });
}

export interface Shell {
  readonly outlet: HTMLElement;
  onRoute(route: Route): void;
}

export function createShell(root: HTMLElement): Shell {
  applyTheme();
  const links = new Map<string, HTMLAnchorElement>();
  const nav = h('nav', { class: 'side-nav', 'aria-label': 'Main' }, NAV.map((g) =>
    h('div', { class: 'nav-group' },
      h('p', { class: 'nav-heading' }, g.group),
      h('ul', null, g.items.map((item) => {
        const a = h('a', { href: `#/${item.path}`, class: 'nav-link', title: item.label }, icon(item.icon, 20), h('span', { class: 'nav-text' }, item.label));
        links.set(item.path, a);
        return h('li', null, a);
      })))));
  const collapse = h('button', { type: 'button', class: 'collapse-btn', 'aria-label': 'Collapse the side panel', title: 'Collapse' }, icon('chevrons-left', 18));
  const user = h('div', { class: 'side-user' },
    h('span', { class: 'avatar', 'aria-hidden': 'true' }, 'AA'),
    h('span', { class: 'nav-text user-text' }, h('strong', null, 'Amira Admin'), h('span', null, 'Administrator')));
  const signOut = h('a', { href: '#/signin', class: 'nav-link nav-action', title: 'Sign out' }, icon('arrow-up-right', 20), h('span', { class: 'nav-text' }, 'Sign out'));
  const panel = h('aside', { class: 'side-panel ui-on-dark', id: 'side-panel' },
    h('div', { class: 'side-fill' }),
    h('div', { class: 'side-inner' },
      h('div', { class: 'side-top' }, h('a', { href: '#/dashboard', class: 'logo-link', 'aria-label': 'Innovo Submittals: dashboard' }, logo()), collapse),
      nav,
      h('div', { class: 'side-bottom' },
        themeButton(),
        user,
        signOut,
        h('div', { class: 'nav-text side-note' },
          pill('Sample data · not live', 'accent', 'info'),
          h('button', { type: 'button', class: 'link-btn', on: { click: resetData } }, 'Reset sample data')))));
  const menuBtn = h('button', { type: 'button', class: 'menu-btn', 'aria-label': 'Open the menu', 'aria-controls': 'side-panel', 'aria-expanded': 'false' }, icon('menu', 22));
  const topbar = h('header', { class: 'topbar ui-on-dark' }, menuBtn, h('a', { href: '#/dashboard', class: 'logo-link', 'aria-label': 'Innovo Submittals: dashboard' }, logo()), pill('Sample data', 'accent'));
  const scrim = h('div', { class: 'nav-scrim' });
  const outlet = h('main', { class: 'outlet', id: 'main', tabindex: '-1' });
  const skip = h('a', { href: '#main', class: 'skip-link', on: { click: (e) => { e.preventDefault(); outlet.focus(); } } }, 'Skip to content');
  const canvas = h('div', { class: 'ui-canvas', 'aria-hidden': 'true' }, h('div', { class: 'ui-canvas__mesh' }));
  const app = h('div', { class: ['app', store.view.navCollapsed && 'nav-collapsed'] }, panel, h('div', { class: 'main-col' }, topbar, outlet));
  root.append(skip, canvas, app, scrim);

  const setMenu = (open: boolean) => {
    document.body.classList.toggle('menu-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    if (open) links.values().next().value?.focus();
  };
  menuBtn.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
  scrim.addEventListener('click', () => setMenu(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('menu-open')) { setMenu(false); menuBtn.focus(); } });
  collapse.addEventListener('click', () => store.setView({ navCollapsed: !store.view.navCollapsed }));
  store.on((kind) => {
    if (kind !== 'view') return;
    applyTheme();
    app.classList.toggle('nav-collapsed', store.view.navCollapsed);
    collapse.setAttribute('aria-label', store.view.navCollapsed ? 'Expand the side panel' : 'Collapse the side panel');
    collapse.replaceChildren(icon(store.view.navCollapsed ? 'chevrons-right' : 'chevrons-left', 18));
  });

  return {
    outlet,
    onRoute(route) {
      setMenu(false);
      for (const [path, a] of links) {
        const on = path === route.path;
        a.classList.toggle('active', on);
        if (on) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      }
      window.scrollTo(0, 0);
    },
  };
}

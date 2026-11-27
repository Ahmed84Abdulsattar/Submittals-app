/**
 * Sign in (ADR-0013: local accounts, no SSO). Sample only: the demo administrator is filled in and Sign in always
 * enters; the demo accounts list fills another user's e-mail (the demo still shows the administrator's screens).
 * Drawn as a full-viewport layer over the shell so it needs nothing from it.
 */
import logoSlate from '../../../../../../docs/branding/logo/innovo-slate.svg';
import { h, icon } from '../../core/dom';
import { navigate, type PageDef } from '../../core/router';
import { store } from '../../core/store';
import { button, pill, rings } from '../../ui';

const ROLE_NAME: Readonly<Record<string, string>> = { ADMIN: 'Administrator', TECHNICAL_MANAGER: 'Technical Manager', ENGINEER: 'Engineer', VIEWER: 'Viewer' };

function logo(): HTMLElement {
  const el = h('span', { class: 'b-signin-logo', role: 'img', 'aria-label': 'Innovo' });
  // Static brand asset from the repo (docs/branding/logo), inlined at build time: not data.
  el.innerHTML = logoSlate;
  el.querySelector('svg')?.setAttribute('aria-hidden', 'true');
  return el;
}

function field(label: string, type: string, value: string, autocomplete: string): { wrap: HTMLElement; input: HTMLInputElement } {
  const id = `signin-${type}`;
  const input = h('input', { id, type, class: 'field input', value, autocomplete, required: true });
  return { wrap: h('div', { class: 'field-wrap' }, h('label', { for: id, class: 'field-label' }, label), input), input };
}

export const signinPage: PageDef = {
  path: 'signin',
  title: 'Sign in',
  render: () => {
    const admin = store.data.users.find((u) => u.role === 'ADMIN');
    const email = field('Email', 'email', admin?.email ?? 'admin@innovogroup.com', 'username');
    const password = field('Password', 'password', 'sample-password', 'current-password');
    const enter = (e?: Event) => {
      e?.preventDefault();
      document.body.classList.remove('b-signin-open');
      layer.remove();
      navigate('dashboard');
    };
    const accounts = h('details', { class: 'b-accounts' },
      h('summary', null, icon('chevron-right', 16), 'Demo accounts'),
      h('p', { class: 'b-sub' }, 'Demo mode only. Each account has a different role.'),
      h('ul', null, store.data.users.filter((u) => u.status === 'ACTIVE').map((u) =>
        h('li', null, h('button', { type: 'button', class: 'b-account', on: { click: () => { email.input.value = u.email; email.input.focus(); } } },
          h('strong', null, u.name), h('span', { class: 'b-sub' }, `${ROLE_NAME[u.role] ?? u.role} · ${u.email}`))))));
    const form = h('form', { class: 'b-signin-card glass-overlay', novalidate: true, on: { submit: enter } },
      pill('Sample · not live', 'accent', 'info'),
      h('h1', { class: 'b-signin-title' }, 'Sign in'),
      h('p', { class: 'b-sub' }, 'Use the account your administrator created for you.'),
      email.wrap, password.wrap,
      button('Sign in', { variant: 'primary', type: 'submit' }),
      h('p', { class: 'b-sub b-signin-note' }, 'This is a sample: Sign in always enters, as Amira Admin (Administrator). Nothing is sent anywhere.'),
      accounts);
    const layer = h('div', { class: 'b-signin', role: 'region', 'aria-label': 'Sign in' },
      h('div', { class: 'ui-canvas', 'aria-hidden': 'true' }, h('div', { class: 'ui-canvas__mesh' })),
      h('div', { class: 'b-signin-rings', 'aria-hidden': 'true' }, rings()),
      h('div', { class: 'b-signin-grid' },
        h('div', { class: 'b-signin-brand' }, logo(), h('p', { class: 'b-signin-tagline' }, 'Submittals for every Innovo project, in one register')),
        form));
    document.body.classList.add('b-signin-open');
    document.body.append(layer);
    form.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
    return () => {
      document.body.classList.remove('b-signin-open');
      layer.remove();
    };
  },
};

/** Entry point of the standalone interactive demo (one HTML file, offline, sample data). */
import { h } from './core/dom';
import { startRouter, type PageDef } from './core/router';
import { dashboardPage } from './pages/a/dashboard';
import { progressPage } from './pages/a/progress';
import { registerPage } from './pages/a/register';
import { PAGES_B } from './pages/b';
import { createShell } from './shell';
import { dismissOverlays, emptyState } from './ui';

const PAGES: readonly PageDef[] = [dashboardPage, progressPage, registerPage, ...PAGES_B];

/** A page that throws shows an error panel instead of a blank screen. */
const guarded = (page: PageDef): PageDef => ({
  ...page,
  render(ctx) {
    try {
      return page.render(ctx);
    } catch (error) {
      console.error(error);
      ctx.root.replaceChildren(emptyState({ tone: 'error', title: 'This page could not be shown', text: 'Something went wrong with the sample data. Use "Reset sample data" in the side panel and try again.' }));
      return undefined;
    }
  },
});

function boot(): void {
  const root = document.getElementById('app') ?? document.body.appendChild(h('div', { id: 'app' }));
  const shell = createShell(root);
  // First open (no address yet): the sign-in screen, as in the app. Any #/… link opens its page directly.
  if (!window.location.hash) window.location.hash = '#/signin';
  startRouter(PAGES.map(guarded), shell.outlet, (route) => {
    dismissOverlays();
    shell.onRoute(route);
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

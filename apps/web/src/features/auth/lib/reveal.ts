import { canViewTransition } from '@innovo/ui';

/** v4 §14.4.1: the login reveal is the one 560 ms transition. */
export const REVEAL_MS = 560;
const EASE_OUT_EXPO = 'cubic-bezier(0.16, 1, 0.3, 1)';
const COMMIT_TIMEOUT_MS = 2000;

export interface Point {
  x: number;
  y: number;
}

/** Radius that covers the whole viewport from `origin` (farthest corner). */
export function coverRadius(origin: Point, width: number, height: number): number {
  const dx = Math.max(origin.x, width - origin.x);
  const dy = Math.max(origin.y, height - origin.y);
  return Math.ceil(Math.hypot(dx, dy));
}

/** Resolves once the URL has left `from` (the new route has committed), or after the time-out. */
function leftPath(from: string): Promise<void> {
  return new Promise((resolve) => {
    const started = performance.now();
    const tick = () => {
      if (window.location.pathname !== from || performance.now() - started > COMMIT_TIMEOUT_MS) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/**
 * "The rings open the app" (v4 §14.3 Login): the navigation runs inside a View Transition whose new page is revealed
 * by an expanding `clip-path: circle()` from the sign-in button (560 ms ease-out-expo); the dashboard entrance runs
 * after. Without the API, with reduced motion or on a low-performance device: the plain navigation.
 */
export function revealFrom(origin: Point | null, navigate: () => void): void {
  if (origin === null || !canViewTransition()) {
    navigate();
    return;
  }
  const from = window.location.pathname;
  const transition = document.startViewTransition(async () => {
    navigate();
    await leftPath(from);
  });
  const r = coverRadius(origin, window.innerWidth, window.innerHeight);
  const at = `at ${origin.x}px ${origin.y}px`;
  void transition.ready.then(() =>
    document.documentElement.animate(
      { clipPath: [`circle(22px ${at})`, `circle(${r}px ${at})`] },
      { duration: REVEAL_MS, easing: EASE_OUT_EXPO, pseudoElement: '::view-transition-new(page)' },
    ),
  );
}

/** Centre of an element in viewport coordinates (the contracted 44 px button). */
export function centreOf(el: Element | null): Point | null {
  if (!el) return null;
  const box = el.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

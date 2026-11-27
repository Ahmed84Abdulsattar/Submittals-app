import type { Page } from '@playwright/test';

export interface FocusState {
  visible: boolean;
  description: string;
}

/**
 * Is the focused element visibly marked (WCAG 2.4.7)? The element's look while focused (outline, box-shadow, border,
 * background, its ::before / ::after rings, the register row's leading bar) is compared with its look once blurred; a
 * difference is an indicator. Focus is then put back, so the Tab sequence continues from the same place (keyboard
 * modality keeps :focus-visible).
 */
export function focusIndicator(page: Page): Promise<FocusState> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return { visible: false, description: '(body: focus lost)' };
    const paint = (s: CSSStyleDeclaration): string =>
      [s.content, s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.borderWidth, s.backgroundColor, s.opacity, s.scale].join('|');
    const look = (): string => {
      const cell = el.matches('tr') ? el.querySelector('td') : null;
      const bar = cell ? getComputedStyle(cell, '::before').scale : '';
      const own = paint(getComputedStyle(el));
      return [own, getComputedStyle(el).textDecorationLine, paint(getComputedStyle(el, '::before')), paint(getComputedStyle(el, '::after')), bar].join('#');
    };
    const focused = look();
    const outlined = getComputedStyle(el).outlineStyle !== 'none' && parseFloat(getComputedStyle(el).outlineWidth) > 0;
    el.blur();
    const blurred = look();
    el.focus();
    const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? '';
    const role = el.getAttribute('role') ?? el.tagName.toLowerCase();
    return { visible: outlined || focused !== blurred, description: `${role} "${name}"` };
  });
}

/** Running CSS animations / transitions that move, scale or resize something (opacity and colour fades are allowed). */
export function motionAnimations(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const MOVING = /^(transform|translate|scale|rotate|inset|top|left|right|bottom|width|height|offsetPath|offset-path|clipPath|clip-path)/;
    const out: string[] = [];
    for (const animation of document.getAnimations()) {
      const effect = animation.effect;
      if (!(effect instanceof KeyframeEffect) || animation.playState !== 'running') continue;
      const duration = Number(effect.getComputedTiming().duration ?? 0);
      if (duration <= 1) continue;
      const props = new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame)).filter((key) => MOVING.test(key)));
      if (animation instanceof CSSTransition && MOVING.test(animation.transitionProperty)) props.add(animation.transitionProperty);
      if (props.size === 0) continue;
      const target = effect.target instanceof Element ? `${effect.target.tagName.toLowerCase()}.${Array.from(effect.target.classList).slice(0, 3).join('.')}` : '?';
      out.push(`${target} ${[...props].join(',')} ${duration}ms`);
    }
    return out;
  });
}

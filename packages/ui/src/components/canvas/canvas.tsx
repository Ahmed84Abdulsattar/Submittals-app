import { RingsMark } from './rings-mark';

/**
 * The page background (v3 section 12.1): one fixed element painted once, behind everything. A base wash, a four-blob
 * mesh from brand colours (aqua, sky, ocean, periwinkle), a top light, the rings watermark and a bundled grain tile.
 * Static by default. The shell turns the slow drift on with `data-canvas-drift="on"` on <html> (fine pointer, wide
 * screen, visible tab, no overlay open, no reduced motion, `data-perf` not low). Render it ONCE in the root layout.
 */
export function Canvas() {
  return (
    <div aria-hidden="true" className="ui-canvas ui-aura">
      <div className="ui-canvas__mesh" />
      <div className="ui-canvas__light" />
      <RingsMark size={1400} className="ui-canvas__rings" />
      <div className="ui-canvas__grain" />
    </div>
  );
}

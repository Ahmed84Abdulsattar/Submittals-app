/**
 * The page background: one fixed element painted once, behind everything. A near-white base and one faint aqua light
 * at the top end (canvas.css). Static. Render it ONCE in the root layout.
 */
export function Canvas() {
  return (
    <div aria-hidden="true" className="ui-canvas ui-aura">
      <div className="ui-canvas__mesh" />
    </div>
  );
}

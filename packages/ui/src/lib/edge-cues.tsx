import type { ReactNode } from 'react';

/**
 * Frame of a sideways scroller: the scroller (which carries `data-more-x`) and, over its two edges, the strips that show
 * on the side where content is cut off (data-table.css). Decorative; the corners follow the surface around the frame.
 */
export function EdgeCues({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-w-0 rounded-[inherit]">
      {children}
      <span aria-hidden="true" className="ui-edge-cue ui-edge-cue--start" />
      <span aria-hidden="true" className="ui-edge-cue ui-edge-cue--end" />
    </div>
  );
}

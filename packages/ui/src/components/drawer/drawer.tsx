import { DialogSurface, type DialogSurfaceProps } from '../overlay/dialog-surface';

export interface DrawerProps extends Omit<DialogSurfaceProps, 'placement' | 'widthClass'> {
  size?: 'md' | 'lg';
  /**
   * end (default): docked to the inline-end edge, for record details. start: docked to the inline-start edge,
   * for the navigation drawer on phones (use with `surface="dark"`).
   */
  side?: 'end' | 'start';
}

const widths = {
  md: 'sm:max-w-md',
  lg: 'sm:max-w-2xl',
  nav: 'max-w-[min(300px,85vw)]',
} as const;

/**
 * Side panel (full width at 360px). Docked to the inline-end edge by default, for record details and editing
 * next to a list, e.g. the submittal drawer in the register. `side="start"` is the 300 px (max 85 vw) navigation
 * drawer: slides in from the inline start, focus trap, Esc, scrim click, scroll lock, focus returns to its trigger.
 */
export function Drawer({ size = 'md', side = 'end', ...rest }: DrawerProps) {
  return (
    <DialogSurface
      {...rest}
      placement={side}
      widthClass={side === 'start' ? widths.nav : widths[size]}
    />
  );
}

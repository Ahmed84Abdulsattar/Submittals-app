import { DialogSurface, type DialogSurfaceProps } from '../overlay/dialog-surface';

export interface ModalProps extends Omit<DialogSurfaceProps, 'placement' | 'widthClass'> {
  size?: 'sm' | 'md' | 'lg';
}

const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' } as const;

/**
 * Centred dialog for short tasks and confirmations. Focus is trapped, Esc and the scrim close it,
 * and focus returns to the trigger. Keep one primary action in the footer.
 */
export function Modal({ size = 'md', ...rest }: ModalProps) {
  return <DialogSurface {...rest} placement="center" widthClass={widths[size]} />;
}

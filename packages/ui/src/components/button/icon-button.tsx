import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Tooltip } from '../tooltip/tooltip';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: IconName;
  /** Required: the accessible name AND the tooltip text. */
  label: string;
  /** Toggle state (aria-pressed), shown as the selected pill (aqua 16 %). */
  pressed?: boolean;
}

/**
 * Icon-only button: a visible 36 px tinted circle with a 44 px hit area (an invisible ring around it) and a tooltip on
 * hover and keyboard focus. Same states as every control: hover fill +6 % and scale 1.06 (ui-pop), pressed
 * scale 0.97 (ui-press), focus ring, disabled 40 % and still.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, pressed, className, type = 'button', ...rest },
  ref,
) {
  return (
    <Tooltip content={label} delay={300}>
      <button
        ref={ref}
        type={type}
        aria-label={label}
        aria-pressed={pressed}
        className={cx(
          'ui-focus ui-press ui-pop relative inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg before:absolute before:-inset-1 before:content-[""] disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled)',
          pressed ? 'bg-aqua/16' : 'bg-tint hover:bg-tint-hover active:bg-tint-press',
          className,
        )}
        {...rest}
      >
        <Icon name={icon} size={20} />
      </button>
    </Tooltip>
  );
});

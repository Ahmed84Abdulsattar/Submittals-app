import { forwardRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Spinner } from '../feedback/spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Inline-start icon. */
  icon?: IconName;
  /** Inline-end icon. */
  trailingIcon?: IconName;
  /**
   * Shows a spinner, sets aria-busy and ignores clicks. A loading submit button also blocks its form: the click (and
   * Enter in a field, which clicks the default button) is cancelled, so a running request is never sent twice.
   */
  loading?: boolean;
  fullWidth?: boolean;
  children?: ReactNode;
}

/**
 * States, the same for every control: rest has a visible container; hover changes colour or fill only (nothing lifts
 * or glows); pressed scales to 0.98 in 80 ms (ui-press); focus-visible 2 px ring with 2 px offset (ui-focus); disabled
 * 40 % opacity, no edge or shadow, not-allowed cursor. 8 px radius.
 */
const base =
  'ui-focus ui-press inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border text-sm font-medium disabled:cursor-not-allowed disabled:border-transparent disabled:opacity-(--opacity-disabled) disabled:shadow-none aria-disabled:cursor-not-allowed';

const tintFill = 'bg-tint text-fg hover:bg-tint-hover active:bg-tint-press';

/**
 * Hierarchy: primary = slate with a 4 % top light and white text, aqua text on hover (aqua with slate text on dark
 * surfaces); secondary = white field with a steel edge (slate on hover); tertiary = tinted with a 1 px tint edge;
 * ghost = tinted without edge. Danger reuses the "rejected" tint (never coral text).
 */
const variants: Record<ButtonVariant, string> = {
  primary:
    'ui-btn-primary border-primary bg-primary text-on-primary hover:text-primary-hover-fg disabled:hover:text-on-primary',
  secondary:
    'border-field-edge bg-field text-fg shadow-[var(--field-inset)] hover:border-field-edge-hover active:bg-tint-press',
  tertiary: `border-edge-tint font-semibold ${tintFill}`,
  ghost: `border-transparent ${tintFill}`,
  danger: 'border-rejected bg-rejected-tint text-fg',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3',
  md: 'min-h-11 px-4',
};

/**
 * The Button look as a class string, for an element that must stay a link (a router Link to another page) but should
 * read as a button: `<Link href="/x" className={buttonClass('secondary', 'sm')}>`. Same states as Button; for a link,
 * put the icon inside it yourself (`<Icon size={20} />`).
 */
export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', fullWidth = false): string {
  return cx(base, 'no-underline', variants[variant], sizes[size], fullWidth && 'w-full');
}

function Content(p: Pick<ButtonProps, 'icon' | 'trailingIcon' | 'children' | 'loading'>) {
  return (
    <>
      {p.loading ? <Spinner size={16} label="" /> : p.icon && <Icon name={p.icon} size={20} />}
      {p.children}
      {p.trailingIcon && <Icon name={p.trailingIcon} size={16} />}
    </>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon, trailingIcon, loading, fullWidth, disabled, className, children, type = 'button', onClick, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={loading ? cancel : onClick}
      className={cx(buttonClass(variant, size, fullWidth), className)}
      {...rest}
    >
      <Content {...{ icon, trailingIcon, loading }}>{children}</Content>
    </button>
  );
});

/** A loading button does nothing: cancelling the click also stops a form submit. */
function cancel(e: MouseEvent<HTMLButtonElement>) {
  e.preventDefault();
}

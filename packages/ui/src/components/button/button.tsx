import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { useMagnet } from '../../lib/use-magnet';
import { Spinner } from '../feedback/spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Inline-start icon. */
  icon?: IconName;
  /** Inline-end icon. A tertiary button with no icon at all gets a chevron here: it is never bare text. */
  trailingIcon?: IconName;
  /** Shows a spinner, sets aria-busy and ignores clicks. */
  loading?: boolean;
  fullWidth?: boolean;
  /**
   * Primary CTA only (one per view: Upload Excel, New lesson, New user, Import n, Sign in): follows the pointer up to
   * 3 px / 2 px with the label 1 px further, the sheen enters from the side the pointer came from; snaps back with the
   * damped spring. Fine pointers with rich motion only (section 14.4.6).
   */
  magnetic?: boolean;
  children?: ReactNode;
}

/**
 * States (v2.2 section 10.3, D36), the same for every control: rest has a visible container; hover fill +6 %, lifts
 * 1 px and fades in the glow (ui-raise), a chevron nudges 2 px; pressed scale 0.97 in 90 ms and fill +10 %
 * (ui-press); focus-visible 2 px ring with 2 px offset (ui-focus); disabled 40 % opacity, no edge or shadow, no
 * motion, not-allowed cursor. Reduced motion keeps the fill and glow change and drops the movement.
 */
const base =
  'ui-focus ui-press ui-raise inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border text-sm font-medium disabled:cursor-not-allowed disabled:border-transparent disabled:opacity-(--opacity-disabled) disabled:shadow-none aria-disabled:cursor-not-allowed';

const tintFill = 'bg-tint text-fg hover:bg-tint-hover active:bg-tint-press';

/**
 * Hierarchy, no bare text: primary = slate pill (aqua on dark surfaces); secondary = field-filled pill with a 1 px
 * edge; tertiary = tinted pill with a 1 px tint edge, always with an icon or chevron (the action-link look, D36);
 * ghost = tinted pill without edge or automatic chevron (for buttons that carry their own icon). Danger reuses the
 * "rejected" tint (never coral text).
 */
const variants: Record<ButtonVariant, string> = {
  primary:
    'ui-btn-primary border-primary bg-primary text-on-primary hover:text-primary-hover-fg disabled:hover:text-on-primary',
  secondary:
    'border-field-edge bg-field text-fg shadow-[var(--glass-highlight)] hover:bg-field-hover active:bg-tint-press',
  tertiary: `border-edge-tint font-semibold ${tintFill}`,
  ghost: `border-transparent ${tintFill}`,
  danger: 'border-rejected bg-rejected-tint text-fg',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3',
  md: 'min-h-11 px-4',
};

/** Chevrons move 2 px towards where they point on hover (ui-nudge-*); other icons stay still. */
const nudge: Partial<Record<IconName, string>> = {
  'chevron-right': 'ui-nudge-end',
  'chevron-left': 'ui-nudge-start',
  'chevron-down': 'ui-nudge-down',
  'chevron-up': 'ui-nudge-up',
  'chevrons-right': 'ui-nudge-end',
  'chevrons-left': 'ui-nudge-start',
};

function Content(
  p: Pick<ButtonProps, 'icon' | 'trailingIcon' | 'children' | 'variant' | 'loading'>,
) {
  const chevron =
    p.variant === 'tertiary' && !p.icon && !p.trailingIcon ? 'chevron-right' : p.trailingIcon;
  return (
    <>
      {p.loading ? (
        <Spinner size={16} label="" />
      ) : (
        p.icon && <Icon name={p.icon} size={20} className={nudge[p.icon]} />
      )}
      {p.children}
      {chevron && <Icon name={chevron} size={16} className={nudge[chevron]} />}
    </>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    icon,
    trailingIcon,
    loading,
    fullWidth,
    disabled,
    className,
    children,
    type = 'button',
    onClick,
    magnetic = false,
    ...rest
  },
  ref,
) {
  const isMagnet = magnetic && variant === 'primary';
  const magnet = useMagnet(isMagnet);
  const content = <Content {...{ icon, trailingIcon, variant, loading }}>{children}</Content>;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={loading ? undefined : onClick}
      className={cx(base, variants[variant], sizes[size], fullWidth && 'w-full', isMagnet && 'ui-magnet', className)}
      {...rest}
      onPointerEnter={chain(magnet.onPointerEnter, rest.onPointerEnter)}
      onPointerMove={chain(magnet.onPointerMove, rest.onPointerMove)}
      onPointerLeave={chain(magnet.onPointerLeave, rest.onPointerLeave)}
    >
      {isMagnet ? <span className="ui-magnet-label">{content}</span> : content}
    </button>
  );
});

/** Runs the button's own handler, then the caller's. */
function chain<E>(own: (e: E) => void, theirs?: (e: E) => void) {
  return (e: E) => {
    own(e);
    theirs?.(e);
  };
}

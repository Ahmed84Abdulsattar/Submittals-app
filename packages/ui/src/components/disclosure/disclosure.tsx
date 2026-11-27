import { useId, useState, type ReactNode } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';

export interface DisclosureProps {
  /** Button text, e.g. "Manual upload (fallback)". */
  title: string;
  /** Controlled open state. Omit to let it manage itself. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  children: ReactNode;
}

/**
 * Disclosure: a tinted pill button with a chevron that rotates 90 degrees (spring) when the content opens. Replaces the
 * browser's native triangle. aria-expanded and aria-controls point at the region.
 */
export function Disclosure({
  title,
  open,
  defaultOpen,
  onOpenChange,
  className,
  children,
}: DisclosureProps) {
  const [inner, setInner] = useState(defaultOpen ?? false);
  const isOpen = open ?? inner;
  const panel = useId();
  const toggle = () => {
    onOpenChange?.(!isOpen);
    setInner(!isOpen);
  };
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panel}
        onClick={toggle}
        className="ui-focus ui-press ui-raise inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-edge-tint bg-tint px-4 text-sm font-medium text-fg hover:bg-tint-hover active:bg-tint-press"
      >
        <Icon
          name="chevron-right"
          size={16}
          className={cx(
            'ui-motion transition-transform duration-(--motion-base) ease-spring',
            isOpen && 'rotate-90',
          )}
        />
        {title}
      </button>
      <div id={panel} hidden={!isOpen} className="mt-3">
        {children}
      </div>
    </div>
  );
}

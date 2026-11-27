import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Button } from '../button/button';

export interface ErrorStateProps {
  title?: string;
  /** Plain-language explanation and what the user can do next. */
  message?: string;
  /** Technical detail (error code, request id), collapsed by default. */
  details?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

/** Inline failure panel for a failed load. Announced to screen readers; offers a retry. */
export function ErrorState({
  title = 'Something went wrong',
  message,
  details,
  onRetry,
  retryLabel = 'Try again',
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cx('flex flex-col items-center gap-3 px-4 py-10 text-center', className)}
    >
      <span className="inline-flex size-12 items-center justify-center rounded-full border border-rejected bg-rejected-tint">
        <Icon name="alert" size={24} />
      </span>
      <h3 className="text-base font-semibold">{title}</h3>
      {message && <p className="max-w-prose text-sm text-fg-muted">{message}</p>}
      {onRetry && (
        <Button variant="secondary" icon="revise" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
      {details && (
        <details className="max-w-full text-start text-xs text-fg-muted">
          <summary className="ui-focus cursor-pointer rounded-sm">Details</summary>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap">{details}</pre>
        </details>
      )}
    </div>
  );
}

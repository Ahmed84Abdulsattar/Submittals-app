'use client';

import { LOG_TYPES, type LogType } from '@innovo/contracts';
import { SegmentedControl, Select } from '@innovo/ui';
import { filterMessages as text, logTypeLabel } from './messages';

export interface LogSwitchProps {
  value: LogType;
  /** The logs offered (default all three): one project's logs, from `useProjectLogTypes`. */
  options?: readonly LogType[];
  onChange: (logType: LogType) => void;
  /** `content` (default) sizes each segment to its label, so the row stays one line on a laptop. */
  fit?: 'equal' | 'content';
  /** Phones: the switch spans the row with compact labels, so all three logs fit at 360 px (D45). */
  compact?: boolean;
  /** A dropdown instead of the segments, full width (narrow rows that hold other controls, e.g. below 768 px). */
  narrow?: boolean;
  /** The label is for screen readers only (the scope bar, whose one row has no label line). */
  hideLabel?: boolean;
}

const pick = (next: string, onChange: (logType: LogType) => void) => {
  const logType = LOG_TYPES.find((t) => t === next);
  if (logType) onChange(logType);
};

/**
 * THE Log switch of every control row: Shop Drawings / Materials / As Built, one log at a time, Shop Drawings by
 * default, no combined view (D40). The same label line, height and place (after the project) on every page.
 */
export function LogSwitch(props: LogSwitchProps) {
  const { value, options = LOG_TYPES, onChange, fit = 'content', compact = false, narrow = false, hideLabel = false } = props;
  if (options.length === 1 && options[0]) return <SingleLog logType={options[0]} hideLabel={hideLabel} />;
  const choices = options.map((option) => ({ value: option, label: logTypeLabel(option) }));
  if (narrow) {
    return (
      <Select label={text.logType} hideLabel={hideLabel} wrapperClassName="w-full" options={choices} value={value} onValueChange={(next) => pick(next, onChange)} />
    );
  }
  return (
    <SegmentedControl
      label={text.logType}
      showLabel={!hideLabel}
      fit={compact ? 'content' : fit}
      fullWidth={compact}
      density={compact ? 'compact' : 'default'}
      options={choices}
      value={value}
      onValueChange={(next) => pick(next, onChange)}
    />
  );
}

/**
 * D53: a project with one log has nothing to switch: the log is stated as static text on the same 20 px label line and
 * 44 px control line as its neighbours, never a lone segment that looks like a stray button.
 */
function SingleLog({ logType, hideLabel }: { logType: LogType; hideLabel: boolean }) {
  return (
    <div role="group" aria-label={text.logType} className="flex min-w-0 flex-col gap-1.5">
      {!hideLabel && (
        <span aria-hidden="true" className="flex h-5 items-center text-sm font-medium leading-5 text-fg">
          {text.logType}
        </span>
      )}
      <span data-single-log="" className="flex min-h-11 items-center whitespace-nowrap px-1 text-base font-medium text-fg">
        {logTypeLabel(logType)}
      </span>
    </div>
  );
}

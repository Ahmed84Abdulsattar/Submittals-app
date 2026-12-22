import { MAX_REPORT_TEXT, type MonthReportText } from '@innovo/contracts';
import { Textarea } from '@innovo/ui';
import { monthEndMessages } from './messages';
import { TEXT_KEYS } from './report-parts';

interface NoteFieldsProps {
  text: MonthReportText;
  onChange: (text: MonthReportText) => void;
  /** The writer left a box. */
  onLeave?: () => void;
  /** A save of these boxes is on its way. */
  disabled?: boolean;
}

/** The three optional boxes of the written report. */
export function NoteFields({ text, onChange, onLeave, disabled }: NoteFieldsProps) {
  return TEXT_KEYS.map((key) => (
    <Textarea
      key={key}
      label={monthEndMessages.text.fields[key]}
      rows={3}
      disabled={disabled}
      maxLength={MAX_REPORT_TEXT}
      value={text[key]}
      onChange={(e) => onChange({ ...text, [key]: e.target.value })}
      onBlur={onLeave}
    />
  ));
}

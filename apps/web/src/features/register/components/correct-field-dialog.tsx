import { CONSULTANT_CODES, type Submittal } from '@innovo/contracts';
import { Button, DatePicker, Input, Modal, Select, Textarea } from '@innovo/ui';
import { useState } from 'react';
import { useCreateCorrection } from '../hooks/use-corrections';
import { checkCorrection, correctionErrorMessage, dateOrderMessage } from '../lib/correction-form';
import { type FieldView, displayField } from '../lib/fields';
import { registerMessages } from '../messages';

const text = registerMessages.correct;

interface CorrectFieldDialogProps {
  submittal: Submittal;
  field: FieldView;
  onClose: () => void;
}

const codeOptions = CONSULTANT_CODES.map((code) => ({ value: code, label: code }));

function ValueInput({ field, value, error, disabled, onChange }: {
  field: FieldView;
  value: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const common = { label: text.newValue, error, disabled };
  if (field.kind === 'date') return <DatePicker {...common} value={value} onChange={onChange} />;
  if (field.kind === 'code') {
    return <Select {...common} placeholder={text.blank} options={codeOptions} value={value} onValueChange={onChange} />;
  }
  return (
    <Input
      {...common}
      type={field.kind === 'count' ? 'number' : 'text'}
      min={field.kind === 'count' ? 0 : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function useCorrectionForm(submittal: Submittal, field: FieldView, onClose: () => void) {
  const [value, setValue] = useState(field.value === null ? '' : String(field.value));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ value?: string; reason?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const create = useCreateCorrection(submittal.projectId, submittal.id);
  const submit = () => {
    const checked = checkCorrection({ field: field.key, kind: field.kind, value, reason });
    setErrors(checked.ok ? {} : checked.errors);
    setFailure(null);
    if (!checked.ok) return;
    const onError = (e: Error) => {
      const atField = dateOrderMessage(e, field.key, submittal);
      if (atField !== undefined) return setErrors({ value: atField });
      setFailure(correctionErrorMessage(e));
    };
    create.mutate(checked.input, { onSuccess: onClose, onError });
  };
  return { value, setValue, reason, setReason, errors, failure, submit, pending: create.isPending };
}

/** The Excel value a field has under any correction in effect (the row shows the corrected one). */
function excelValueOf(submittal: Submittal, field: FieldView) {
  const inEffect = submittal.corrections.find((c) => c.field === field.key && (c.status === 'ACTIVE' || c.status === 'CONFLICT'));
  return inEffect ? inEffect.excelValue : field.value;
}

/** Form of one correction: the new value and a mandatory reason, checked with the API's schema before it is sent. */
export function CorrectFieldDialog({ submittal, field, onClose }: CorrectFieldDialogProps) {
  const form = useCorrectionForm(submittal, field, onClose);
  return (
    <Modal
      open
      busy={form.pending}
      onClose={onClose}
      title={text.title}
      description={text.description}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={form.pending} onClick={onClose}>{text.cancel}</Button>
          <Button type="submit" form="correct-field-form" loading={form.pending}>{text.save}</Button>
        </div>
      }
    >
      <form
        id="correct-field-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          form.submit();
        }}
      >
        <Input label={text.field} value={field.label} readOnly />
        <p className="text-sm">
          <span className="text-fg-muted">{text.excelValue}: </span>
          <span className="font-medium">{displayField(field.kind, excelValueOf(submittal, field))}</span>
        </p>
        <ValueInput field={field} value={form.value} error={form.errors.value} disabled={form.pending} onChange={form.setValue} />
        <Textarea label={text.reason} hint={text.reasonHint} required disabled={form.pending} value={form.reason} error={form.errors.reason} onChange={(e) => form.setReason(e.target.value)} />
        {form.failure !== null && <p role="alert" className="text-sm font-medium">{form.failure}</p>}
      </form>
    </Modal>
  );
}

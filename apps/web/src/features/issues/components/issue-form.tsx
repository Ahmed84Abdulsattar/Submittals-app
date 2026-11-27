'use client';

import type { ReactNode } from 'react';
import { DatePicker, Input } from '@innovo/ui';
import { issuesMessages as m } from '../messages';
import { type DraftKey, type IssueDraft } from '../lib/draft';

interface FieldSpec {
  label: string;
  kind: 'text' | 'date';
  required?: boolean;
  hint?: string;
}

const SPECS: Record<DraftKey, FieldSpec> = {
  title: { label: m.form.fields.title, kind: 'text', required: true },
  buildingCodes: { label: m.form.fields.buildingCodes, kind: 'text', hint: m.form.buildingsHint },
  actionBy: { label: m.form.fields.actionBy, kind: 'text' },
  targetDate: { label: m.form.fields.targetDate, kind: 'date' },
  suggestion: { label: m.form.fields.suggestion, kind: 'text' },
  issuedAt: { label: m.form.fields.issuedAt, kind: 'date' },
  letterReference: { label: m.form.fields.letterReference, kind: 'text' },
  eiNo: { label: m.form.fields.eiNo, kind: 'text' },
  risk: { label: m.form.fields.risk, kind: 'text' },
  affectedActivities: { label: m.form.fields.affectedActivities, kind: 'text' },
  originator: { label: m.form.fields.originator, kind: 'text' },
};

interface IssueFormProps {
  id: string;
  fields: readonly DraftKey[];
  draft: IssueDraft;
  /** Messages by field key (from validation or from the API's field errors). */
  errors: Partial<Record<DraftKey, string>>;
  disabled: boolean;
  onChange: (key: DraftKey, value: string) => void;
  onSubmit: () => void;
  children?: ReactNode;
}

interface FormFieldProps {
  name: DraftKey;
  draft: IssueDraft;
  error: string | undefined;
  disabled: boolean;
  onChange: (key: DraftKey, value: string) => void;
}

function FormField({ name, draft, error, disabled, onChange }: FormFieldProps) {
  const spec = SPECS[name];
  const common = { label: spec.label, required: spec.required, hint: spec.hint, error, disabled };
  return spec.kind === 'date' ? (
    <DatePicker {...common} value={draft[name]} onChange={(v) => onChange(name, v)} />
  ) : (
    <Input {...common} value={draft[name]} onChange={(e) => onChange(name, e.target.value)} />
  );
}

/** The edit form of one issue; the buttons live in the drawer footer and submit it by form id. */
export function IssueForm({
  id,
  fields,
  draft,
  errors,
  disabled,
  onChange,
  onSubmit,
  children,
}: IssueFormProps) {
  return (
    <form
      id={id}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
      {fields.map((key) => (
        <FormField
          key={key}
          name={key}
          draft={draft}
          error={errors[key]}
          disabled={disabled}
          onChange={onChange}
        />
      ))}
    </form>
  );
}

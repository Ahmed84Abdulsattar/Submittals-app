'use client';

import type { ReactNode } from 'react';
import { DatePicker, Input, MultiPick, Textarea } from '@innovo/ui';
import { useProjectOptions } from '@/shared/filters';
import { issuesMessages as m } from '../messages';
import { submittalsOf, withSubmittal, type DraftKey, type IssueDraft } from '../lib/draft';
import { SubmittalsField } from './submittals-field';

interface FieldSpec {
  label: string;
  kind: 'text' | 'date' | 'long' | 'projects' | 'submittals';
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
  projectIds: { label: m.form.fields.projectIds, kind: 'projects', hint: m.form.projectsHint },
  submittals: { label: m.form.fields.submittals, kind: 'submittals' },
  category: { label: m.form.fields.category, kind: 'text', hint: m.form.categoryHint },
  resolution: { label: m.form.fields.resolution, kind: 'long' },
  actionsTaken: { label: m.form.fields.actionsTaken, kind: 'long' },
};

const idsOf = (text: string) => text.split(',').filter((id) => id !== '');

/** The projects the issue names, as chips "<code> · <name>" (ids in the draft, never typed). */
function ProjectsField({ draft, disabled, onChange }: Pick<FormFieldProps, 'draft' | 'disabled' | 'onChange'>) {
  const { projects } = useProjectOptions(false);
  const options = projects.map((p) => ({ value: p.id, hint: p.code, label: p.name }));
  return (
    <MultiPick
      label={SPECS.projectIds.label}
      hint={options.length > 0 ? SPECS.projectIds.hint : m.form.noProjects}
      options={options}
      value={idsOf(draft.projectIds)}
      onChange={(next) => onChange('projectIds', next.join(','))}
      disabled={disabled}
      placeholder={m.form.addProject}
      noneText={m.form.noneChosen}
      allChosenText={m.form.allChosen}
    />
  );
}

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
  if (spec.kind === 'projects') return <ProjectsField draft={draft} disabled={disabled} onChange={onChange} />;
  if (spec.kind === 'submittals') {
    const chosen = submittalsOf(draft);
    return (
      <SubmittalsField
        {...{ label: spec.label, value: chosen, projectIds: idsOf(draft.projectIds), error, disabled }}
        onAdd={(s) => Object.entries(withSubmittal(draft, s)).forEach(([key, value]) => onChange(key as DraftKey, value))}
        onRemove={(s) => onChange('submittals', JSON.stringify(chosen.filter((c) => c !== s)))}
      />
    );
  }
  if (spec.kind === 'long') return <Textarea {...common} rows={3} value={draft[name]} onChange={(e) => onChange(name, e.target.value)} />;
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

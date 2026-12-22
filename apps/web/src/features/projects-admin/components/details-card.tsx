'use client';

import { useState, type FormEvent } from 'react';
import { UpdateProjectSchema, type Project } from '@innovo/contracts';
import { Button, Card, Input, useToast } from '@innovo/ui';
import { useUpdateProject } from '../hooks/use-projects-admin';
import { settingsMessages } from '../messages';

const m = settingsMessages.details;

type Field = 'name' | 'reviewDaysRev0' | 'reviewDaysResubmission' | 'rejectionTarget' | 'excelAgeWarningDays';
type Errors = Partial<Record<Field, string>>;

const QUOTES = /^[\s"'‘’“”]+|[\s"'‘’“”]+$/g;
const messageOf: Record<Field, string> = {
  name: m.invalidName,
  reviewDaysRev0: m.invalidDays,
  reviewDaysResubmission: m.invalidDays,
  rejectionTarget: m.invalidTarget,
  excelAgeWarningDays: m.invalidDays,
};

/** Number inputs hold two or three digits: 10 rem wide at most (D54). */
const NUMBER = 'max-w-40';

/** Percent shown to people, fraction stored: 0.1 is 10. */
const toPercent = (fraction: number) => String(Math.round(fraction * 1000) / 10);

/** Checks the form with the API's own schema; the keys it rejects get a plain message. */
function validate(values: Record<Field, string>) {
  const parsed = UpdateProjectSchema.safeParse({
    name: values.name.replace(QUOTES, ''),
    reviewDaysRev0: Number(values.reviewDaysRev0),
    reviewDaysResubmission: Number(values.reviewDaysResubmission),
    rejectionTarget: values.rejectionTarget.trim() === '' ? Number.NaN : Number(values.rejectionTarget) / 100,
    excelAgeWarningDays: Number(values.excelAgeWarningDays),
  });
  if (parsed.success) return { data: parsed.data, errors: {} as Errors };
  const errors: Errors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] as Field | undefined;
    if (key) errors[key] = messageOf[key];
  }
  return { data: null, errors };
}

function useDetailsForm(project: Project) {
  const [values, setValues] = useState<Record<Field, string>>({
    name: project.name,
    reviewDaysRev0: String(project.reviewDaysRev0),
    reviewDaysResubmission: String(project.reviewDaysResubmission),
    rejectionTarget: toPercent(project.settings.rejectionTarget),
    excelAgeWarningDays: String(project.settings.excelAgeWarningDays),
  });
  const [errors, setErrors] = useState<Errors>({});
  const update = useUpdateProject(project.id);
  const toast = useToast();
  const bind = (field: Field) => ({
    value: values[field],
    error: errors[field],
    // The fields wait while a save is on its way: a change typed now would not be in it.
    disabled: update.isPending,
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [field]: e.target.value })),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = validate(values);
    setErrors(result.errors);
    if (!result.data) return;
    update.mutate(result.data, {
      onSuccess: (saved) => {
        setValues((v) => ({ ...v, name: saved.name }));
        toast.show({ tone: 'success', title: m.saved });
      },
    });
  };
  return { bind, submit, update };
}

/** Name, review days (first submission / resubmission), rejection target and the age at which the Excel is old. */
export function DetailsCard({ project }: { project: Project }) {
  const { bind, submit, update } = useDetailsForm(project);
  return (
    <Card title={m.title} description={m.description}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input label={m.name} {...bind('name')} />
        {/* Two- or three-digit values: the inputs are capped at 10 rem (labels keep one line in 15 rem), so the row reads
            as settings, not a form wall (D54). */}
        <div className="grid gap-4 sm:grid-cols-[repeat(3,minmax(0,15rem))]">
          <Input label={m.reviewDaysRev0} type="number" inputMode="numeric" min={1} max={365} {...bind('reviewDaysRev0')} className={NUMBER} />
          <Input label={m.reviewDaysResubmission} type="number" inputMode="numeric" min={1} max={365} {...bind('reviewDaysResubmission')} className={NUMBER} />
          <Input label={m.rejectionTarget} type="number" inputMode="decimal" min={0} max={100} step="any" hint={m.rejectionHint} {...bind('rejectionTarget')} className={NUMBER} />
          <Input label={m.excelAge} type="number" inputMode="numeric" min={1} max={365} hint={m.excelAgeHint} {...bind('excelAgeWarningDays')} className={NUMBER} />
        </div>
        {update.isError && (
          <p role="alert" className="text-sm font-medium">
            {m.failed}
          </p>
        )}
        <div className="pt-1">
          <Button type="submit" loading={update.isPending}>
            {m.save}
          </Button>
        </div>
      </form>
    </Card>
  );
}

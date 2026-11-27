import type { Project, Submittal } from '@innovo/contracts';
import { Button, CalculatedMarker } from '@innovo/ui';
import type { RegisterAccess } from '../hooks/use-access';
import { type FieldGroup, groupFields } from '../lib/field-groups';
import { type FieldView, displayField } from '../lib/fields';
import { formatDateTime } from '../lib/labels';
import { registerMessages } from '../messages';

const text = registerMessages.facts;

interface SubmittalFactsProps {
  project: Project;
  submittal: Submittal;
  access: RegisterAccess;
  /** Opens the correction form for a field. */
  onCorrect: (field: FieldView) => void;
}

/** The Excel value of a field that carries a correction, shown next to the effective value. */
function excelValueOf(submittal: Submittal, key: string): string | null {
  const active = submittal.corrections.find(
    (c) => c.field === key && (c.status === 'ACTIVE' || c.status === 'CONFLICT'),
  );
  return active ? displayField('text', active.excelValue) : null;
}

/** Overdue Days is read from Excel as-is: the file's last-saved time goes on its own caption line under the label. */
function FileSavedCaption({ project, submittal }: { project: Project; submittal: Submittal }) {
  const saved = project.sourceFiles[submittal.logType]?.lastModified ?? null;
  if (saved === null || submittal.overdueSource !== 'EXCEL') return null;
  return <dd className="order-3 m-0 text-xs text-fg-muted">{text.fileSaved(formatDateTime(saved))}</dd>;
}

interface FactProps extends SubmittalFactsProps {
  field: FieldView;
  correctable: boolean;
}

/** Value first (14 / 500) with the Excel value and the Correct action, its label under it (12 / 400 muted). */
function Fact({ field, submittal, project, correctable, onCorrect }: FactProps) {
  const excel = excelValueOf(submittal, field.key);
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="order-2 text-xs text-fg-muted">{field.label}</dt>
      <dd className="order-1 m-0 flex flex-wrap items-center gap-x-2 gap-y-1 break-words text-sm font-medium">
        <span>{displayField(field.kind, field.value)}</span>
        {field.key === 'overdueDays' && submittal.overdueSource === 'CALCULATED' && <CalculatedMarker />}
        {excel !== null && <span className="text-xs font-normal text-fg-muted">{text.excelWas(excel)}</span>}
        {correctable && (
          <Button size="sm" variant="ghost" icon="pencil" aria-label={text.correctActionFor(field.label)} onClick={() => onCorrect(field)}>
            {text.correctAction}
          </Button>
        )}
      </dd>
      {field.key === 'overdueDays' && <FileSavedCaption project={project} submittal={submittal} />}
    </div>
  );
}

/** One group under an 11 / 600 caps overline with a hairline. */
function Group({ group, isCorrectable, ...props }: SubmittalFactsProps & { group: FieldGroup; isCorrectable: (f: FieldView) => boolean }) {
  const id = `facts-${group.id}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-hair pt-3">
      <h3 id={id} className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-muted">
        {text.groups[group.id]}
      </h3>
      <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 min-[420px]:grid-cols-2">
        {group.fields.map((field) => (
          <Fact key={field.key} {...props} field={field} correctable={isCorrectable(field)} />
        ))}
      </dl>
    </section>
  );
}

/**
 * Every field of the row as in Excel, grouped (Item, Parties, Review, References, Notes, From the file); blank fields
 * are named once in a closing "Not filled" line. A Technical Manager gets "Correct" on correctable Input fields only.
 */
export function SubmittalFacts(props: SubmittalFactsProps) {
  const { submittal, access } = props;
  const isCorrectable = (field: FieldView) =>
    access.canCorrect && access.correctableFields(submittal.logType).includes(field.key);
  const keep = (field: FieldView) => isCorrectable(field) || excelValueOf(submittal, field.key) !== null;
  const { groups, notFilled } = groupFields(submittal, { keep });
  return (
    <div role="group" aria-label={text.label} className="flex flex-col gap-5">
      {groups.map((group) => (
        <Group key={group.id} {...props} group={group} isCorrectable={isCorrectable} />
      ))}
      {notFilled.length > 0 && (
        <p className="border-t border-hair pt-3 text-xs text-fg-muted">
          <span className="font-semibold">{text.notFilled}</span> {notFilled.join(', ')}
        </p>
      )}
    </div>
  );
}

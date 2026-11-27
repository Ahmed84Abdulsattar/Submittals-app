'use client';

import type { AnalysisMappingRequired, DetectedSheet, ImportMapping } from '@innovo/contracts';
import { Button, DataTable, Select, type Column } from '@innovo/ui';
import { useState } from 'react';
import { duplicateFields, headerLabel, initialChoices, missingRequired, toColumns, type Choices } from '../lib/mapping';
import { mappingMessages as m } from '../mapping-messages';

interface LegacyMappingProps {
  detected: AnalysisMappingRequired;
  /** Label of the import button; the parent decides what else blocks it (project code, permission). */
  submitLabel: string;
  busy: boolean;
  failed: boolean;
  /** Reason the import is not allowed now (shown, button disabled); null when it is. */
  blockedReason: string | null;
  /** Called when the mapping is valid and the user imports. */
  onConfirm: (mapping: ImportMapping) => void;
  onCancel: () => void;
}

interface FieldSelectsProps {
  detected: AnalysisMappingRequired;
  sheet: DetectedSheet;
  choices: Choices;
  onChange: (field: string, header: string) => void;
}

function FieldSelects({ detected, sheet, choices, onChange }: FieldSelectsProps) {
  const missing = missingRequired(detected.fields, choices);
  const duplicates = duplicateFields(choices);
  const options = sheet.headers.map((h) => ({ value: h.header, label: headerLabel(h) }));
  return (
    <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
      {detected.fields.map((f) => (
        <Select
          key={f.field}
          label={`${f.label} (${f.required ? m.required : m.optional})`}
          placeholder={m.notInFile}
          value={choices[f.field] ?? ''}
          options={options}
          required={f.required}
          error={missing.has(f.field) ? m.missing : duplicates.has(f.field) ? m.duplicate : undefined}
          onChange={(e) => onChange(f.field, e.target.value)}
        />
      ))}
    </div>
  );
}

type PreviewRow = { n: number; cells: Record<string, string> };

/** The first rows of the sheet read the way the current mapping would read them. */
function Preview({ detected, sheet, choices }: Omit<FieldSelectsProps, 'onChange'>) {
  const fields = detected.fields.filter((f) => choices[f.field]);
  const columnOf = (field: string) => sheet.headers.find((h) => h.header === choices[field])?.column ?? 0;
  const rows: PreviewRow[] = sheet.sampleRows.map((row, i) => ({
    n: i + 1,
    cells: Object.fromEntries(fields.map((f) => [f.field, row[columnOf(f.field) - 1] ?? ''])),
  }));
  const columns: readonly Column<PreviewRow>[] = fields.map((f) => ({
    id: f.field,
    header: f.label,
    cell: (r) => r.cells[f.field] || m.emptyCell,
    className: 'min-w-28',
  }));
  if (fields.length === 0) return <p className="text-sm text-fg-muted">{m.previewNone}</p>;
  return <DataTable caption={m.previewCaption} columns={columns} rows={rows} getRowId={(r) => String(r.n)} />;
}

function useMappingStep(detected: AnalysisMappingRequired, onConfirm: (mapping: ImportMapping) => void) {
  const first = detected.sheets.find((s) => s.name === detected.sheet) ?? detected.sheets[0];
  const [sheetName, setSheetName] = useState(first?.name ?? '');
  const sheet = detected.sheets.find((s) => s.name === sheetName) ?? first;
  const [choices, setChoices] = useState<Choices>(() => (sheet ? initialChoices(detected.fields, sheet) : {}));
  const blocked = missingRequired(detected.fields, choices).size > 0 || duplicateFields(choices).size > 0;
  const pickSheet = (name: string) => {
    const next = detected.sheets.find((s) => s.name === name);
    if (!next) return;
    setSheetName(name);
    setChoices(initialChoices(detected.fields, next));
  };
  const save = () => {
    if (blocked || !sheet) return;
    onConfirm({ sheet: sheet.name, headerRow: sheet.headerRow, columns: toColumns(choices) });
  };
  return { sheet, choices, setChoices, pickSheet, save, blocked };
}

interface ActionsProps {
  s: { blocked: boolean; save: () => void };
  submitLabel: string;
  busy: boolean;
  blockedReason: string | null;
  onCancel: () => void;
}

function MappingActions({ s, submitLabel, busy, blockedReason, onCancel }: ActionsProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button loading={busy} disabled={s.blocked || busy || blockedReason !== null} onClick={s.save}>
        {submitLabel}
      </Button>
      <Button variant="secondary" disabled={busy} onClick={onCancel}>
        {m.cancel}
      </Button>
    </div>
  );
}

/** "Match the columns": one select per field, pre-filled with the importer's proposal (admins only). */
export function LegacyMapping({ detected, submitLabel, busy, failed, blockedReason, onConfirm, onCancel }: LegacyMappingProps) {
  const s = useMappingStep(detected, onConfirm);
  if (!s.sheet) return null;
  return (
    <section aria-label={m.title} className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">{m.title}</h3>
        <p className="text-sm text-fg-muted">{m.description(detected.fileName)}</p>
      </div>
      <div className="space-y-4">
        {detected.sheets.length > 1 && (
          <Select
            label={m.sheet}
            value={s.sheet.name}
            options={detected.sheets.map((x) => ({ value: x.name, label: x.name }))}
            onChange={(e) => s.pickSheet(e.target.value)}
          />
        )}
        <p className="text-sm font-medium">{m.detected(s.sheet.name, s.sheet.headerRow)}</p>
        <FieldSelects
          detected={detected}
          sheet={s.sheet}
          choices={s.choices}
          onChange={(field, header) => s.setChoices((c) => ({ ...c, [field]: header }))}
        />
        <h3 className="text-base font-semibold">{m.previewTitle}</h3>
        <Preview detected={detected} sheet={s.sheet} choices={s.choices} />
        {(failed || blockedReason) && (
          <p role="alert" className="text-sm font-medium">
            {blockedReason ?? m.failed}
          </p>
        )}
        <MappingActions s={s} submitLabel={submitLabel} busy={busy} blockedReason={blockedReason} onCancel={onCancel} />
      </div>
    </section>
  );
}

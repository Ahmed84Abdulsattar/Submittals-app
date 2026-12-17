'use client';

import type { ProjectImage } from '@innovo/contracts';
import { Combobox, ProjectThumb, Skeleton, cx, type ComboboxOption } from '@innovo/ui';
import { useMemo, useState } from 'react';
import { afterPaint } from '../navigation';
import { filterMessages as text } from './messages';

/** A project option; `thumb` (D43) carries the project code (typed to find it) and its photo for the chosen one. */
export interface ProjectOption {
  value: string;
  label: string;
  thumb?: { code: string; image: ProjectImage | null };
}

/**
 * One width for every Project picker: 256 px when the row has the room, down to 176 px before anything in the row moves
 * to a second line (long names get an ellipsis + title).
 */
const WIDTH = 'w-full sm:w-auto sm:min-w-44 sm:max-w-64 sm:flex-[1_1_11rem]';

export interface ProjectSelectProps {
  /** Selected project id or "" for all projects. */
  value: string;
  options: readonly ProjectOption[];
  /** Label of the "all" option; omit when one project must always be chosen. */
  allLabel?: string;
  onChange: (projectId: string) => void;
  /** The project list is still loading: a skeleton of the same size is shown. */
  isLoading?: boolean;
}

/**
 * THE Project picker, used by every screen that has one (Dashboard, Register, Subcontractors, Progress): type a project
 * code or part of its name and pick from the matches (there will be many projects, a long dropdown does not scale).
 * Same label, width and height everywhere; a same-size skeleton while loading; disabled "No projects yet" when empty.
 */
export function ProjectSelect({ value: urlValue, options, allLabel, onChange, isLoading = false }: ProjectSelectProps) {
  const [value, choose] = useChosen(urlValue, onChange);
  const choices = useMemo(() => toChoices(options, allLabel), [options, allLabel]);
  if (isLoading) return <ProjectSelectSkeleton />;
  const option = options.find((o) => o.value === value);
  const empty = options.length === 0;
  return (
    <Combobox
      wrapperClassName={WIDTH}
      label={text.project}
      title={option ? `${option.thumb?.code ?? ''} ${option.label}`.trim() : allLabel}
      placeholder={empty ? text.noProjects : (allLabel ?? text.projectPlaceholder)}
      noMatch={text.projectNoMatch}
      countLabel={text.projectCount}
      options={choices}
      value={value}
      disabled={empty}
      onChange={choose}
      leading={option?.thumb ? <SelectedThumb thumb={option.thumb} /> : undefined}
    />
  );
}

/** "All projects" first (value ""), then the projects with their code as the hint (shown and matched). */
function toChoices(options: readonly ProjectOption[], allLabel: string | undefined): ComboboxOption[] {
  const projects = options.map((o) => ({ value: o.value, label: o.label, ...(o.thumb ? { hint: o.thumb.code } : {}) }));
  return allLabel === undefined ? projects : [{ value: '', label: allLabel }, ...projects];
}

/**
 * D55: the choice shows in the next frame, before the page starts on its figures (`afterPaint`). The page follows the URL in a transition (a whole page of figures re-renders),
 * so the controlled picker would show the old project until that render commits; it shows the chosen one meanwhile and
 * follows `value` again as soon as it changes (or when the page keeps the old one, the next time it renders another).
 */
function useChosen(value: string, onChange: (projectId: string) => void): [string, (projectId: string) => void] {
  const [chosen, setChosen] = useState<{ id: string; from: string } | null>(null);
  if (chosen !== null && chosen.from !== value) setChosen(null);
  const choose = (id: string) => {
    setChosen({ id, from: value });
    afterPaint(() => onChange(id));
  };
  return [chosen !== null && chosen.from === value ? chosen.id : value, choose];
}

function ProjectSelectSkeleton() {
  return (
    <div className={WIDTH} role="status" aria-label={text.projectLoading}>
      <span className="mb-1.5 flex h-5 items-center text-caption font-medium leading-5 text-fg">{text.project}</span>
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

/**
 * The chosen project's thumbnail: a 28 px leading tile inside the 44 px field (8 px from its start and bottom edges),
 * decorative (the field names the project) and click-through, so a press on it focuses the field.
 */
function SelectedThumb({ thumb }: { thumb: NonNullable<ProjectOption['thumb']> }) {
  const { image, code } = thumb;
  // The wrapper is positioned: `.ui-thumb` itself is position: relative (unlayered CSS, wins over a utility).
  return (
    <span data-selected-thumb="" className={cx('pointer-events-none absolute bottom-2 start-2 flex')}>
      <ProjectThumb
        photoUrl={image?.thumbUrl ?? null}
        {...(image ? { focal: { x: image.focalX * 100, y: image.focalY * 100 } } : {})}
        code={code}
        size="sm"
      />
    </span>
  );
}

'use client';

import type { ProjectImage } from '@innovo/contracts';
import { ProjectThumb, Select, Skeleton, cx, type SelectOption } from '@innovo/ui';
import { useState } from 'react';
import { filterMessages as text } from './messages';

/** A project option; `thumb` (D43) puts the chosen project's photo thumbnail beside the select. */
export interface ProjectOption extends SelectOption {
  thumb?: { code: string; image: ProjectImage | null };
}

/** One width for every Project select: never squashed, never wider than 320 px (long names get an ellipsis + title). */
const WIDTH = 'w-full sm:w-64 sm:min-w-52 sm:max-w-80 sm:shrink-0';

export interface ProjectSelectProps {
  /** Selected project id or "" for all projects. */
  value: string;
  options: readonly ProjectOption[];
  /** Label of the empty option; omit when one project must always be chosen. */
  allLabel?: string;
  onChange: (projectId: string) => void;
  /** The project list is still loading: a skeleton of the same size is shown. */
  isLoading?: boolean;
}

/**
 * THE Project select, used by every screen that has one (Dashboard, Register, Subcontractors, Progress, Lessons, Issues):
 * same label, width and height; a same-size skeleton while loading; a disabled "No projects yet" when there is none.
 */
export function ProjectSelect({ value: urlValue, options, allLabel, onChange, isLoading = false }: ProjectSelectProps) {
  const [value, choose] = useChosen(urlValue, onChange);
  if (isLoading) return <ProjectSelectSkeleton />;
  if (options.length === 0) {
    return (
      <Select
        wrapperClassName={WIDTH}
        label={text.project}
        placeholder={text.noProjects}
        options={[]}
        value=""
        disabled
        onChange={() => undefined}
      />
    );
  }
  const option = options.find((o) => o.value === value);
  const select = (
    <Select
      wrapperClassName={option?.thumb ? 'w-full' : WIDTH}
      className={cx('truncate', option?.thumb && 'ps-11')}
      title={option?.label ?? allLabel}
      label={text.project}
      placeholder={allLabel}
      options={options}
      value={value}
      onChange={(e) => choose(e.target.value)}
    />
  );
  if (!option?.thumb) return select;
  // D53: the thumbnail sits INSIDE the trigger (leading tile), so the "Project" label starts at the control's edge.
  return (
    <div className={cx(WIDTH, 'relative')}>
      {select}
      <SelectedThumb thumb={option.thumb} />
    </div>
  );
}

/**
 * D55: the choice shows in the same frame. The page follows the URL in a transition (a whole page of figures re-renders),
 * so the controlled select would show the old project until that render commits; it shows the chosen one meanwhile and
 * follows `value` again as soon as it changes (or when the page keeps the old one, the next time it renders another).
 */
function useChosen(value: string, onChange: (projectId: string) => void): [string, (projectId: string) => void] {
  const [chosen, setChosen] = useState<{ id: string; from: string } | null>(null);
  if (chosen !== null && chosen.from !== value) setChosen(null);
  const choose = (id: string) => {
    setChosen({ id, from: value });
    onChange(id);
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
 * The chosen project's thumbnail: a 28 px leading tile inside the 44 px select (8 px from its start and bottom edges),
 * decorative (the select names the project) and click-through, so a press on it opens the select.
 */
function SelectedThumb({ thumb }: { thumb: NonNullable<ProjectOption['thumb']> }) {
  const { image, code } = thumb;
  // The wrapper is positioned: `.ui-thumb` itself is position: relative (unlayered CSS, wins over a utility).
  return (
    <span data-selected-thumb="" className="pointer-events-none absolute bottom-2 start-2 flex">
      <ProjectThumb
        photoUrl={image?.thumbUrl ?? null}
        {...(image ? { focal: { x: image.focalX * 100, y: image.focalY * 100 } } : {})}
        code={code}
        size="sm"
      />
    </span>
  );
}

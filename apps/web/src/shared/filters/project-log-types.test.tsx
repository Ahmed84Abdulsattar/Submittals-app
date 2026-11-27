import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { LogType, ProjectSummary } from '@innovo/contracts';
import { project, summaryOf } from '../project/test-utils';
import { ReportFilterBar } from './report-filter-bar';
import { logTypeFor } from './report-filters';
import { renderScreen } from './test-utils';
import { useProjectLogTypes } from './use-project-log-types';

afterEach(cleanup);

const withLogs = (id: string, name: string, logTypes: LogType[]): ProjectSummary => ({ ...summaryOf(project), id, name, logTypes });
const palm = withLogs('palm', 'Palm Court', ['MS']);
const tower = withLogs('tower', 'Tower Residences', ['SD', 'MS', 'AB']);
const listing = { listProjects: () => Promise.resolve({ items: [palm, tower] }) };

/** A screen with the Project select (or All projects) and the Log switch, its state kept locally like the URL would. */
function Screen({ start }: { start: string }) {
  const [projectId, setProjectId] = useState(start);
  const [logType, setLogType] = useState<LogType>('SD');
  const logTypes = useProjectLogTypes(projectId || null, logType, setLogType);
  return (
    <ReportFilterBar
      filters={{ logType }}
      options={undefined}
      onChange={(patch) => patch.logType && setLogType(patch.logType)}
      onClear={() => undefined}
      fields={['project', 'logType']}
      logTypes={logTypes}
      project={{
        value: projectId,
        allLabel: 'All projects',
        options: [palm, tower].map((p) => ({ value: p.id, label: p.name })),
        onChange: setProjectId,
      }}
    />
  );
}

/** One log is stated as static text (D53), several are a radio switch. */
const single = () => document.querySelector('[data-single-log]')?.textContent;
const offered = () => {
  const one = single();
  return one ? [one] : screen.getAllByRole('radio').map((r) => r.textContent);
};
const checked = () =>
  single() ?? screen.getAllByRole('radio').find((r) => r.getAttribute('aria-checked') === 'true')?.textContent;

describe('the Log switch follows the chosen project', () => {
  it('opens a Materials-only project on Materials and does not offer Shop Drawings or As Built', async () => {
    renderScreen(<Screen start="palm" />, listing);
    await waitFor(() => expect(checked()).toBe('Materials'));
    expect(offered()).toEqual(['Materials']);
    // Nothing to switch: static text on the field geometry, no lone radio that looks like a stray button (D53).
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('group', { name: 'Log' }).textContent).toBe('LogMaterials');
    expect(document.querySelector('[data-single-log]')?.className.split(' ')).toContain('min-h-11');
  });

  it("returns to Shop Drawings after an automatic switch, keeps the user's own log, and offers every log for all projects", async () => {
    renderScreen(<Screen start="tower" />, listing);
    await waitFor(() => expect(offered()).toEqual(['Shop Drawings', 'Materials', 'As Built']));
    expect(checked()).toBe('Shop Drawings');

    // Palm Court has Materials only: the switch moves there automatically...
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'palm' } });
    await waitFor(() => expect(checked()).toBe('Materials'));

    // ...and that automatic choice does not stick: back on Tower it is Shop Drawings again (D45).
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'tower' } });
    await waitFor(() => expect(offered()).toHaveLength(3));
    await waitFor(() => expect(checked()).toBe('Shop Drawings'));

    // A log the user picks is kept.
    fireEvent.click(screen.getByRole('radio', { name: 'Materials' }));
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'palm' } });
    await waitFor(() => expect(checked()).toBe('Materials'));
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'tower' } });
    await waitFor(() => expect(offered()).toHaveLength(3));
    expect(checked()).toBe('Materials');

    fireEvent.click(screen.getByRole('radio', { name: 'As Built' }));
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: '' } });
    await waitFor(() => expect(offered()).toHaveLength(3));
    expect(checked()).toBe('As Built');
  });
});

describe('logTypeFor', () => {
  it('keeps the current log when the project has it (or has none yet), else the first in SD, MS, AB order', () => {
    expect(logTypeFor(['SD', 'MS'], 'MS')).toBe('MS');
    expect(logTypeFor(['AB', 'MS'], 'SD')).toBe('MS');
    expect(logTypeFor([], 'AB')).toBe('AB');
  });
});

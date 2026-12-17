'use client';

import { useState } from 'react';
import type { Issue, IssueType } from '@innovo/contracts';
import { Reveal, Tabs } from '@innovo/ui';
import { ScreenHeader } from '@/shared/project';
import { issuesMessages as m } from './messages';
import { IssueDrawer, type DrawerTarget } from './components/issue-drawer';
import { ImpactCategoriesChart } from './components/impact-categories-chart';
import { IssuesTable } from './components/issues-table';

interface IssueSheetsProps {
  selectedId: string | null;
  onOpen: (issue: Issue) => void;
  onCreate: (type: IssueType) => void;
}

function IssueSheets({ selectedId, onOpen, onCreate }: IssueSheetsProps) {
  const sheet = (type: IssueType) => (
    <IssuesTable type={type} selectedId={selectedId} onOpen={onOpen} onCreate={onCreate} />
  );
  return (
    <Tabs
      label={m.tabsLabel}
      items={[
        { id: 'concern', label: m.tabs.concern, panel: sheet('CONCERN') },
        {
          id: 'impact',
          label: m.tabs.impact,
          panel: (
            <div className="flex flex-col gap-6">
              <ImpactCategoriesChart />
              {sheet('IMPACT')}
            </div>
          ),
        },
      ]}
    />
  );
}

/**
 * Issues screen: Area of concern and Impact log, managed in the app (no Excel source). Everyone sees every issue (D46); the
 * Project picker narrows a sheet to the issues that name that project (ADR-0017 A1). Add and edit in a drawer.
 */
export function IssuesPage() {
  const [target, setTarget] = useState<DrawerTarget | null>(null);
  const selectedId = target?.kind === 'edit' ? target.issue.id : null;

  return (
    <div className="space-y-6">
      <ScreenHeader title={m.pageTitle} />
      <Reveal>
        <IssueSheets
          selectedId={selectedId}
          onOpen={(issue) => setTarget({ kind: 'edit', issue })}
          onCreate={(type) => setTarget({ kind: 'create', type })}
        />
      </Reveal>
      <IssueDrawer target={target} onClose={() => setTarget(null)} />
    </div>
  );
}

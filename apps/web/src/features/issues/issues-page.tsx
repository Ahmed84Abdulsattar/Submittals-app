'use client';

import { useState } from 'react';
import type { Issue, IssueType } from '@innovo/contracts';
import { Button, PageHeader, Tabs } from '@innovo/ui';
import { useCan } from '@/shared/session';
import { issuesMessages as m } from './messages';
import { IssueDrawer, type DrawerTarget } from './components/issue-drawer';
import { ImpactCategoriesChart } from './components/impact-categories-chart';
import { IssuesTable } from './components/issues-table';

const SHEET_OF_TAB: Record<string, IssueType> = { concern: 'CONCERN', impact: 'IMPACT' };

interface IssueSheetsProps {
  tab: string;
  onTabChange: (tab: string) => void;
  selectedId: string | null;
  onOpen: (issue: Issue) => void;
}

function IssueSheets({ tab, onTabChange, selectedId, onOpen }: IssueSheetsProps) {
  const sheet = (type: IssueType) => <IssuesTable type={type} selectedId={selectedId} onOpen={onOpen} />;
  return (
    <Tabs
      label={m.tabsLabel}
      value={tab}
      onValueChange={onTabChange}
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
 * Project picker narrows a sheet to the issues that name that project (ADR-0017 A1). Add and edit in a drawer. The page's
 * one primary action, New issue, sits at the end of the title row and creates on the sheet that is open.
 */
export function IssuesPage() {
  const [target, setTarget] = useState<DrawerTarget | null>(null);
  const [tab, setTab] = useState('concern');
  const canWrite = useCan('issues:write');
  const selectedId = target?.kind === 'edit' ? target.issue.id : null;
  const create = () => setTarget({ kind: 'create', type: SHEET_OF_TAB[tab] ?? 'CONCERN' });
  const newIssue = canWrite ? <Button icon="plus" onClick={create}>{m.newIssue}</Button> : undefined;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={m.pageTitle} actions={newIssue} />
      <IssueSheets tab={tab} onTabChange={setTab} selectedId={selectedId} onOpen={(issue) => setTarget({ kind: 'edit', issue })} />
      <IssueDrawer target={target} onClose={() => setTarget(null)} />
    </div>
  );
}

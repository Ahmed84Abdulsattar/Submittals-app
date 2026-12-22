'use client';

import { PageHeader } from '@innovo/ui';
import { t } from '@/shared/i18n';
import { NoProjectState, ReportBoundary } from '@/shared/project';
import { useRegisterScope } from '../hooks/use-register-scope';
import { useRegisterState } from '../hooks/use-register-state';
import { registerMessages } from '../messages';
import { RegisterContent } from './register-content';
import { RegisterHeaderTools } from './register-header-tools';

/**
 * Register screen: filterable submittal table with a read-only detail drawer (revisions) and Excel export. It opens on
 * All projects (every visible project's latest submittals of one log, with a Project column) until a project is chosen
 * in the Project filter or named by `?project=` (dashboard and palette links), D49.
 */
export function RegisterPage() {
  const state = useRegisterState();
  const scope = useRegisterScope(state.projectId);
  const ready = !scope.isLoading && scope.error === null && !scope.empty;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.register')}
        actions={ready ? <RegisterHeaderTools scope={scope} /> : undefined}
      />
      <ReportBoundary isLoading={scope.isLoading} error={scope.error} onRetry={scope.retry}>
        {scope.empty ? (
          <NoProjectState title={registerMessages.noProjectTitle} description={registerMessages.noProjectDescription} />
        ) : (
          <RegisterContent scope={scope} state={state} />
        )}
      </ReportBoundary>
    </div>
  );
}

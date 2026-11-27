import type { ReactNode } from 'react';
import { PageHeader } from '@innovo/ui';

interface ScreenHeaderProps {
  title: string;
  projectName?: string;
  /** Actions at the end of the title row (wrap under the title on narrow screens). */
  aside?: ReactNode;
}

/** The report screens' header: the design system's PageHeader with the project name as subtitle. */
export function ScreenHeader({ title, projectName, aside }: ScreenHeaderProps) {
  return <PageHeader title={title} subtitle={projectName} actions={aside} className="mb-3!" />;
}

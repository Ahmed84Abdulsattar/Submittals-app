import type { Meta, StoryObj } from '@storybook/react-vite';
import { Card } from '../card/card';
import { ErrorState } from './error-state';
import { Skeleton, Spinner } from './spinner';

function Overview() {
  return (
    <div className="grid max-w-md gap-4">
      <Card title="Spinner">
        <div className="flex items-center gap-3 text-sm">
          <Spinner /> Loading the register
        </div>
      </Card>
      <Card title="Skeleton">
        <div className="grid gap-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-10 w-24" />
        </div>
      </Card>
      <Card title="ErrorState">
        <ErrorState
          message="The register could not be loaded. Check your connection and try again."
          details="GET /api/projects/i-128/submittals 500"
          onRetry={() => undefined}
        />
      </Card>
    </div>
  );
}

const meta = { title: 'Components/Loading and errors', component: Overview } satisfies Meta<
  typeof Overview
>;

export default meta;
export const Overview_: StoryObj<typeof meta> = { name: 'Spinner, Skeleton, ErrorState' };

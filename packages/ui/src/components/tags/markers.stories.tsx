import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from '../badge/badge';
import {
  CalculatedMarker,
  CorrectedBadge,
  MonthStateTag,
  RevisionBadge,
  SourceTag,
} from './markers';

const meta = { title: 'Components/Markers', parameters: { layout: 'padded' } } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** One badge per unified code. Codes and labels are project data; only the tone is fixed. */
export const UnifiedStatusCodes: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Badge status={{ code: 'A', label: 'Approved', tone: 'approved' }} />
      <Badge status={{ code: 'B', label: 'Approved as noted', tone: 'approved' }} />
      <Badge status={{ code: 'C', label: 'Revise and resubmit', tone: 'rejected' }} />
      <Badge status={{ code: 'D', label: 'Rejected', tone: 'rejected' }} />
      <Badge status={{ code: 'E', label: 'For information', tone: 'information' }} />
      <Badge status={{ code: 'UR', label: 'Under review', tone: 'underReview' }} />
      <Badge status={{ code: 'NS', label: 'Not submitted', tone: 'notSubmitted' }} />
      <Badge status={{ code: 'TR', label: 'Terminated', tone: 'terminated' }} />
    </div>
  ),
};

export const RevisionStates: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <RevisionBadge state="L" />
      <RevisionBadge state="S" />
      <RevisionBadge state="X" />
    </div>
  ),
};

export const RowMarkers: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <SourceTag />
      <CorrectedBadge />
      <CorrectedBadge fields={2} />
      <CalculatedMarker />
    </div>
  ),
};

export const MonthStates: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <MonthStateTag state={{ kind: 'live' }} />
      <MonthStateTag state={{ kind: 'notClosed' }} />
      <MonthStateTag state={{ kind: 'closed', version: 1 }} />
      <MonthStateTag state={{ kind: 'closed', version: 3 }} />
    </div>
  ),
};

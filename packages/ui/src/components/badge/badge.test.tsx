import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { statusB, statusC, statusUR } from '../../stories/fixtures';
import { Badge } from './badge';

describe('Badge', () => {
  it('shows code and label as text, never colour alone', () => {
    render(<Badge status={statusC} />);
    expect(screen.getByText('C')).toBeInTheDocument();
    expect(screen.getByText('Revise and resubmit')).toBeInTheDocument();
  });

  it.each([statusB, statusC, statusUR])('draws an icon for $label', (status) => {
    const { container } = render(<Badge status={status} />);
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('keeps the label as accessible name when only the code is shown', () => {
    render(<Badge status={statusUR} display="code" />);
    expect(screen.getByLabelText('Under review (UR)')).toBeInTheDocument();
  });

  it('accepts any project status without a hard-coded code list', () => {
    render(
      <Badge
        status={{ code: 'AN', label: 'Approved as noted', tone: 'approved' }}
        display="label"
      />,
    );
    expect(screen.getByText('Approved as noted')).toBeInTheDocument();
  });
});

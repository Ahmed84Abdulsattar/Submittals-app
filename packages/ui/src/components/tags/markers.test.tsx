import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from '../badge/badge';
import { toneStyles } from '../badge/status';
import {
  CalculatedMarker,
  CorrectedBadge,
  MonthStateTag,
  RevisionBadge,
  SourceTag,
} from './markers';

describe('status tones for the unified codes', () => {
  it.each(['notSubmitted', 'information', 'terminated'] as const)(
    '%s has its own icon and surface',
    (tone) => {
      const { container } = render(<Badge status={{ code: 'X1', label: 'Sample', tone }} />);
      expect(container.querySelector('svg')).not.toBeNull();
      expect(toneStyles[tone].surface).not.toBe(toneStyles.neutral.surface);
    },
  );

  it('uses a distinct icon per category so colour is not the only signal', () => {
    const icons = Object.values(toneStyles).map((t) => t.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });
});

describe('markers', () => {
  it.each([
    ['L', 'L Latest'],
    ['S', 'S Superseded'],
    ['X', 'X Terminated'],
  ] as const)('revision %s shows text and an icon', (state, text) => {
    const { container } = render(<RevisionBadge state={state} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('shows the legacy source, the corrected badge and the calculated marker', () => {
    render(
      <>
        <SourceTag />
        <CorrectedBadge fields={3} />
        <CalculatedMarker />
      </>,
    );
    expect(screen.getByText('Legacy')).toBeInTheDocument();
    expect(screen.getByText('Corrected in app (3)')).toBeInTheDocument();
    expect(screen.getByText('Calculated')).toBeInTheDocument();
  });

  it('names the month state, with the version when closed', () => {
    render(
      <>
        <MonthStateTag state={{ kind: 'live' }} />
        <MonthStateTag state={{ kind: 'notClosed' }} />
        <MonthStateTag state={{ kind: 'closed', version: 3 }} />
      </>,
    );
    expect(screen.getByText('Live')).toBeInTheDocument();
    expect(screen.getByText('Not closed')).toBeInTheDocument();
    expect(screen.getByText('Closed v3')).toBeInTheDocument();
  });
});

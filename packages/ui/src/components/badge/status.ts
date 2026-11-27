import type { IconName } from '../../icons/icon';
import type { StatusTone } from '../../tokens';

/**
 * A status as project data: code and label come from the project's code list (CONTRIBUTING.md 4.7),
 * `tone` is the KPI category it maps to (A / B approved, C / D rejected, UR underReview, NS notSubmitted, E information, TR terminated).
 * Components never hard-code B / C / UR.
 */
export interface StatusDescriptor {
  code: string;
  label: string;
  tone: StatusTone;
}

export interface ToneStyle {
  /** Icon that carries the meaning together with the text, so colour is never the only signal. */
  icon: IconName;
  /** Tinted surface + status-coloured border + theme text colour. */
  surface: string;
  /** Solid status colour, for accents and bars (non-text). */
  solid: string;
  /** Short word for assistive tech and tooltips. */
  name: string;
}

export const toneStyles: Record<StatusTone, ToneStyle> = {
  approved: {
    icon: 'check-circle',
    surface: 'border-approved bg-approved-tint text-fg',
    solid: 'bg-approved',
    name: 'Approved',
  },
  rejected: {
    icon: 'revise',
    surface: 'border-rejected bg-rejected-tint text-fg',
    solid: 'bg-rejected',
    name: 'Rejected',
  },
  underReview: {
    icon: 'clock',
    surface: 'border-review bg-review-tint text-fg',
    solid: 'bg-review',
    name: 'Under review',
  },
  notSubmitted: {
    icon: 'circle',
    surface: 'border-dashed border-nosub bg-nosub-tint text-fg',
    solid: 'bg-nosub',
    name: 'Not submitted',
  },
  information: {
    icon: 'info',
    surface: 'border-info bg-info-tint text-fg',
    solid: 'bg-info',
    name: 'Information',
  },
  terminated: {
    icon: 'ban',
    surface: 'border-terminated bg-terminated-tint text-fg',
    solid: 'bg-terminated',
    name: 'Terminated',
  },
  neutral: {
    icon: 'dot',
    surface: 'border-neutral bg-neutral-tint text-fg',
    solid: 'bg-neutral',
    name: 'Neutral',
  },
};

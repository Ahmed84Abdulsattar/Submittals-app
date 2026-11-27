/**
 * Innovo brand tokens (docs/branding/brand-notes.md). Mirrors src/tokens.css, which feeds Tailwind.
 * Use these in TS-only contexts (stories, tests); use Tailwind classes everywhere else.
 * tokens.contrast.test.ts fails if this file and tokens.css drift apart.
 */
export const colors = {
  slate: '#122023',
  aqua: '#9EF3EE',
  white: '#FFFFFF',
  grey: '#A2ACAB',
  steel: '#6F8695',
  sky: '#8BA8C8',
  surface: '#F4F6F6',
  inkMuted: '#122023B3',
} as const;

/** Support colours: charts, graphs, status badges and infographics ONLY. */
export const chartColors = {
  coral: '#FF6666',
  teal: '#157A6E',
  periwinkle: '#91A6FF',
  ocean: '#208AAE',
  sand: '#BAB1A0',
  cream: '#F5F2B8',
} as const;

/** Brand-approved font weights (no Bold 700+). */
export const fontWeights = { light: 300, regular: 400, medium: 500, semibold: 600 } as const;

/** Type scale in px (brand-notes) plus the v2 roles: chip 11, caption 13, KPI 28 on phones, 40 on desktop. */
export const fontSizes = {
  chip: 11,
  xs: 12,
  caption: 13,
  sm: 14,
  base: 16,
  xl: 20,
  '2xl': 24,
  kpiSm: 28,
  '3xl': 32,
  '4xl': 40,
} as const;

/** v4 type sizes in px (tokens-type-v4.css): overline 11 caps, lead 17, ledger 64. */
export const fontSizesV4 = { overline: 11, lead: 17, ledger: 64 } as const;

/** Radius in px: tags 4, controls 8, overlays 12, cards and tiles 16, hero tray 24. */
export const radii = { sm: 4, md: 8, lg: 12, xl: 16, '2xl': 24 } as const;

/** v2.1 concentric radii in px: hero 28, card 20, hero tile 18, overlay 16, control 10. */
export const glassRadii = { hero: 28, card: 20, tile: 18, overlay: 16, control: 10 } as const;

/** Motion durations in ms and easings (docs/design/motion.md). */
export const motion = {
  instant: 100,
  fast: 150,
  base: 220,
  slow: 400,
  // D36 hover and press motion (interaction.css).
  hover: 180,
  entrance: 600,
  countUp: 700,
  sweep: 1200,
  easeOut: 'cubic-bezier(0.25, 1, 0.5, 1)',
  easeOutExpo: 'cubic-bezier(0.16, 1, 0.3, 1)',
  easeIn: 'cubic-bezier(0.5, 0, 0.75, 0)',
  easeSpring: 'cubic-bezier(0.32, 0.72, 0, 1)',
} as const;

/** Motion v4 (section 14.4.1), mirrored from tokens-motion-v4.css. Durations in ms. */
export const motionV4 = {
  easeOutQuart: 'cubic-bezier(0.25, 1, 0.5, 1)',
  easeOutExpo: 'cubic-bezier(0.16, 1, 0.3, 1)',
  easeMove: 'cubic-bezier(0.65, 0, 0.35, 1)',
  easeDrawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
  easeExit: 'cubic-bezier(0.4, 0, 1, 1)',
  springSettle:
    'linear(0, 0.054, 0.1752, 0.3201, 0.4636, 0.5923, 0.7005, 0.7872, 0.8541, 0.9039, 0.9397, 0.9647, 0.9814, 0.9921, 0.9985, 1.0021, 1.0038, 1.0043, 1.0042, 1.0037, 1.0031, 1.0024, 1.0019, 1.0014, 1)',
  settle: 500,
  press: 90,
  release: 160,
  hoverIn: 140,
  hoverOut: 220,
  state: 200,
  move: 320,
  enter: 420,
  count: 800,
  tween: 500,
  draw: 700,
  drawLine: 900,
  morph: 360,
  arc: 420,
  dim: 120,
  lens: 160,
  routeOut: 120,
  fastPath: 160,
} as const;

/** Status letters of the unified template. TR never appears in KPI charts (terminated rows are excluded). */
export const statusCodes = ['A', 'B', 'C', 'D', 'E', 'UR', 'NS', 'TR'] as const;
export type StatusCode = (typeof statusCodes)[number];

export interface StatusSwatch {
  /** Fill of a chart segment or chip. */
  mark: string;
  /** Letter colour on the mark, at least 4.5:1. */
  ink: string;
  /** Border / ring colour, at least 3:1 on the card (WCAG 1.4.11). */
  edge: string;
}

/**
 * The status palette v2 (docs/design/v2-direction.md 3.1), hex per theme. Mirrors tokens-status.css;
 * tokens.contrast.test.ts fails if they drift. Use the CSS variables in components (see status-map.ts).
 */
export const statusPalette: Record<'light' | 'dark', Record<StatusCode, StatusSwatch>> = {
  light: {
    A: { mark: '#2A9A82', ink: '#122023', edge: '#2A9A82' },
    B: { mark: '#85E9B6', ink: '#122023', edge: '#17895B' },
    C: { mark: '#CB4644', ink: '#FFFFFF', edge: '#CB4644' },
    D: { mark: '#8E0D39', ink: '#FFFFFF', edge: '#8E0D39' },
    E: { mark: '#6E67BD', ink: '#FFFFFF', edge: '#6E67BD' },
    UR: { mark: '#005381', ink: '#FFFFFF', edge: '#005381' },
    NS: { mark: '#C6A758', ink: '#122023', edge: '#8A6E1F' },
    TR: { mark: '#A2ACAB', ink: '#122023', edge: '#6F8695' },
  },
  dark: {
    A: { mark: '#3AA78E', ink: '#122023', edge: '#3AA78E' },
    B: { mark: '#93F7C3', ink: '#122023', edge: '#93F7C3' },
    C: { mark: '#E8605B', ink: '#122023', edge: '#E8605B' },
    D: { mark: '#AA2E4E', ink: '#FFFFFF', edge: '#E0607E' },
    E: { mark: '#6E67BD', ink: '#FFFFFF', edge: '#9A95D6' },
    UR: { mark: '#6FC1F6', ink: '#122023', edge: '#6FC1F6' },
    NS: { mark: '#D3B465', ink: '#122023', edge: '#D3B465' },
    TR: { mark: '#6F8695', ink: '#FFFFFF', edge: '#6F8695' },
  },
};

/**
 * Meaning of a status regardless of its code. Status codes and labels are project data
 * (CONTRIBUTING.md 4.7); the UI only knows these tones. Unified codes: A / B approved, C / D rejected, UR underReview, NS notSubmitted, E information, TR terminated.
 */
export type StatusTone =
  | 'approved'
  | 'rejected'
  | 'underReview'
  | 'notSubmitted'
  | 'information'
  | 'terminated'
  | 'neutral';

/** Series colours used by charts for the two submittal types. */
export const seriesColors = { shopDrawings: colors.slate, material: colors.sky } as const;

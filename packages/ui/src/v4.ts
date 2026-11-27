/** v4 craft exports (docs/design/v2-direction.md section 14), re-exported by index.ts. */
export {
  DOT,
  MINUS,
  NBSP,
  formatAxisPercent,
  formatDate,
  formatDateTime,
  formatDays,
  formatDelta,
  formatFigure,
  formatPercent,
  formatRelative,
  formatShortDate,
  formatTimeZone,
  threeLetterMonth,
} from './lib/format';
export type { DateFormatOptions, FigureFormat } from './lib/format';
export { canAnimateRich, hasFinePointer, isLowPerf } from './lib/motion';
export { CountOf, Figure } from './components/figure/figure';
export type { CountOfProps, FigureAnimation, FigureProps } from './components/figure/figure';
export { canViewTransition, runViewTransition, useViewTransition } from './lib/view-transition';
export type { SharedElements, SharedName, ViewTransitionOptions } from './lib/view-transition';
export {
  FAST_PATH_WINDOW_MS,
  PageEntrance,
  SETTLE_MS,
  entranceModeFor,
  entranceStep,
  resetEntranceHistory,
} from './components/page-entrance/page-entrance';
export type {
  EntranceMode,
  EntranceStepName,
  EntranceStepOptions,
  EntranceStepProps,
  PageEntranceProps,
} from './components/page-entrance/page-entrance';
export { useFlip } from './lib/use-flip';
export type { FlipOptions } from './lib/use-flip';
export { useSwipe } from './lib/use-swipe';
export type { SwipeOptions } from './lib/use-swipe';
export type { ToastAction, ToastCloseReason } from './components/toast/toast-item';
export type { RowGroup } from './components/data-table/types';
export { StatusLensProvider, inLens, lettersOf, useLensTrigger, useStatusLens } from './lib/status-lens';
export type { StatusLensProviderProps, StatusLensState } from './lib/status-lens';
export { easeMove, easeOutExpo, useTween, useTweenedValues } from './lib/use-tween';
export { TitleBlock } from './components/title-block/title-block';
export type { TitleBlockCell, TitleBlockProps } from './components/title-block/title-block';
export { RevisionRibbon } from './components/revision-ribbon/revision-ribbon';
export type { RevisionRibbonProps, RibbonRevision } from './components/revision-ribbon/revision-ribbon';
export { LifecycleTrack } from './components/lifecycle-track/lifecycle-track';
export type { LifecycleNode, LifecycleTrackProps } from './components/lifecycle-track/lifecycle-track';
export { EmptyLine } from './components/empty-state/empty-state';
export type { EmptyLineProps } from './components/empty-state/empty-state';
export { ChartSkeleton, LedgerSkeleton, useLoadingGate } from './components/feedback/skeleton-layouts';
export type { LoadingGateOptions } from './components/feedback/skeleton-layouts';
export type { ChartSkeletonKind } from './charts/chart-container';
export { CommandPalette } from './components/command-palette/command-palette';
export type { CommandPaletteProps } from './components/command-palette/command-palette';
export { buildSections, extractTokens, fuzzyScore } from './components/command-palette/palette-model';
export type {
  CommandAction,
  CommandGroup,
  CommandItem,
  CommandSelection,
  CommandToken,
  TokenVocabulary,
} from './components/command-palette/palette-model';
export { Kbd } from './components/kbd/kbd';
export type { KbdProps } from './components/kbd/kbd';
export { useApplePlatform, useShortcut, useShortcutList } from './lib/use-shortcut';
export type { ShortcutOptions } from './lib/use-shortcut';
export { isTypingTarget, shortcutLabels, shortcutText } from './lib/shortcuts';
export type { ShortcutInfo } from './lib/shortcuts';
export { useSlidingHighlight } from './lib/use-sliding-highlight';
export { useUndoableAction } from './components/toast/use-undoable-action';
export type { UndoableAction, UndoHandle } from './components/toast/use-undoable-action';
export { SelectionBar } from './components/data-table/selection';
export type { SelectionBarProps } from './components/data-table/selection';
export type { TableSelection } from './components/data-table/types';
export { Menu } from './components/menu/menu';
export type { MenuItem, MenuProps } from './components/menu/menu';
export { TypeToArm, armProgress, isArmed } from './components/type-to-arm/type-to-arm';
export type { TypeToArmProps } from './components/type-to-arm/type-to-arm';

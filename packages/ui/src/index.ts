/**
 * @innovo/ui: Innovo design system. Tokens (tokens.css, imported once by the app) and React components.
 * Components take project data (status descriptors, columns) as props; they never hard-code B / C / UR.
 * Guide for screen builders: docs/design/components.md.
 */
export {
  chartColors,
  colors,
  fontSizes,
  motion,
  radii,
  statusCodes,
  statusPalette,
} from './tokens';
export type { StatusCode, StatusSwatch } from './tokens';
export {
  bucketCodes,
  bucketStatus,
  statusColor,
  statusColorDark,
  statusColorOf,
  statusKeyOf,
} from './status-map';
export type { BucketCode, StatusColour } from './status-map';
export type { StatusTone } from './tokens';
export { cx } from './lib/cx';
export { contrastRatio } from './lib/contrast';
export { foldText } from './lib/fold-text';

export { Icon } from './icons/icon';
export type { IconName, IconProps } from './icons/icon';

export { IconButton } from './components/button/icon-button';
export type { IconButtonProps } from './components/button/icon-button';
export { inlineLinkClass, linkClass } from './components/button/text-link';
export { Disclosure } from './components/disclosure/disclosure';
export type { DisclosureProps } from './components/disclosure/disclosure';
export { Button, buttonClass } from './components/button/button';
export type { ButtonProps, ButtonSize, ButtonVariant } from './components/button/button';
export { Field, FieldLayoutContext } from './components/field/field';
export type { FieldOwnProps, FieldProps } from './components/field/field';
export { Input } from './components/input/input';
export { PasswordInput } from './components/input/password-input';
export type { PasswordInputProps } from './components/input/password-input';
export type { InputProps } from './components/input/input';
export { Textarea } from './components/textarea/textarea';
export type { TextareaProps } from './components/textarea/textarea';
export { Select } from './components/select/select';
export type { SelectOption, SelectProps } from './components/select/select';
export { Combobox } from './components/combobox/combobox';
export type { ComboboxProps } from './components/combobox/combobox';
export { MultiPick } from './components/multi-pick/multi-pick';
export type { MultiPickOption, MultiPickProps } from './components/multi-pick/multi-pick';
export type { ComboboxOption } from './components/combobox/rank-options';
export { CheckboxGroup } from './components/checkbox-group/checkbox-group';
export type {
  CheckboxGroupProps,
  CheckboxOption,
} from './components/checkbox-group/checkbox-group';
export { DatePicker } from './components/date-picker/date-picker';
export type { DatePickerProps } from './components/date-picker/date-picker';
export { Card } from './components/card/card';
export type { CardProps } from './components/card/card';
export { StatusChip } from './components/status-chip/status-chip';
export type { StatusChipProps } from './components/status-chip/status-chip';
export { Tooltip } from './components/tooltip/tooltip';
export type { TooltipProps } from './components/tooltip/tooltip';
export { Badge } from './components/badge/badge';
export type { BadgeProps } from './components/badge/badge';
export { toneStyles } from './components/badge/status';
export type { StatusDescriptor, ToneStyle } from './components/badge/status';
export { Tabs } from './components/tabs/tabs';
export type { TabItem, TabsProps } from './components/tabs/tabs';
export { Tag } from './components/tags/tag';
export type { TagProps } from './components/tags/tag';
export {
  CalculatedMarker,
  CorrectedBadge,
  MonthStateTag,
  RevisionBadge,
  SourceTag,
  monthStateLabel,
} from './components/tags/markers';
export type {
  CalculatedMarkerProps,
  CorrectedBadgeProps,
  MonthState,
  MonthStateTagProps,
  RevisionBadgeProps,
  RevisionState,
  SourceTagProps,
} from './components/tags/markers';
export { NO_RATE, formatCount, formatRate } from './lib/format';

export { DataTable } from './components/data-table/data-table';
export { countColumn } from './components/data-table/count-column';
export type { CountColumnOptions } from './components/data-table/count-column';
export { Pagination } from './components/data-table/pagination';
export type { PaginationProps } from './components/data-table/pagination';
export type {
  Column,
  DataTableProps,
  PaginationState,
  SortDirection,
  SortState,
} from './components/data-table/types';

export { Modal } from './components/modal/modal';
export type { ModalProps } from './components/modal/modal';
export { Drawer } from './components/drawer/drawer';
export type { DrawerProps } from './components/drawer/drawer';
export { ToastProvider, useToast } from './components/toast/toast-provider';
export type { ToastApi, ToastProviderProps } from './components/toast/toast-provider';
export type { ToastOptions, ToastTone } from './components/toast/toast-item';

export { EmptyState } from './components/empty-state/empty-state';
export type { EmptyStateProps } from './components/empty-state/empty-state';
export { ConcentricCircles } from './components/empty-state/concentric-circles';
export { ErrorState } from './components/feedback/error-state';
export type { ErrorStateProps } from './components/feedback/error-state';
export { Skeleton, Spinner } from './components/feedback/spinner';
export type { SkeletonProps, SpinnerProps } from './components/feedback/spinner';

export { ChartContainer } from './charts/chart-container';
export type { ChartContainerProps, ChartTable } from './charts/chart-container';
export { DonutChart } from './charts/donut-chart';
export type { DonutChartProps, DonutSlice } from './charts/donut-chart';
export { BarChart } from './charts/bar-chart';
export type { BarChartProps, ChartRow } from './charts/bar-chart';
export { PercentBarChart } from './charts/percent-bar-chart';
export type { PercentBarChartProps } from './charts/percent-bar-chart';
export { ProgressChart } from './charts/progress-chart';
export type { ProgressChartProps } from './charts/progress-chart';
export { ShowAll } from './charts/show-all';
export type { ShowAllProps } from './charts/show-all';
export { ChartLegend } from './charts/chart-legend';
export type { LegendItem } from './charts/chart-legend';
export type { PercentBarSort } from './charts/percent-bar-data';
export type { PercentLabels } from './charts/percent-bar-row';
export type { ChartColorKey, ChartSeries, ChartTarget, ValueFormatter } from './charts/chart-theme';

export { canAnimate } from './lib/motion';
export { layerStyle, useAnchoredLayer } from './lib/use-anchored-layer';
export type { LayerPlace, LayerRules } from './lib/use-anchored-layer';
export { useDismiss } from './lib/use-dismiss';
export { useLastPage } from './lib/use-last-page';

export { Sidebar } from './components/sidebar/sidebar';
export type { SidebarProps } from './components/sidebar/sidebar';
export { useSidebar } from './components/sidebar/sidebar-context';
export type { SidebarState } from './components/sidebar/sidebar-context';
export {
  SidebarButton,
  SidebarItem,
  SidebarSection,
} from './components/sidebar/sidebar-item';
export type {
  SidebarButtonProps,
  SidebarItemProps,
  SidebarLinkComponent,
  SidebarSectionProps,
} from './components/sidebar/sidebar-item';

export { FilterBar, FilterRow } from './components/filters/filter-bar';
export type { FilterBarProps } from './components/filters/filter-bar';
export { FilterChips, FilterToggle } from './components/filters/filter-parts';
export { FilterPanel } from './components/filters/filter-panel';
export type { FilterPanelProps } from './components/filters/filter-panel';
export type {
  FilterChip,
  FilterChipsProps,
  FilterToggleProps,
} from './components/filters/filter-parts';
export { StatusKey } from './components/status-key/status-key';
export type { StatusKeyItem, StatusKeyProps } from './components/status-key/status-key';
export { Aura } from './components/aura/aura';
export { PageHeader } from './components/page-header/page-header';
export type { PageHeaderProps } from './components/page-header/page-header';
export { Breadcrumbs } from './components/page-header/breadcrumbs';
export type { BreadcrumbsProps, Crumb, LinkComponent } from './components/page-header/breadcrumbs';
export { Notice } from './components/notice/notice';
export type { NoticeProps, NoticeTone } from './components/notice/notice';
export { SegmentedControl, nextIndex } from './components/segmented-control/segmented-control';
export type {
  SegmentedControlProps,
  SegmentedOption,
} from './components/segmented-control/segmented-control';
export { useChartMotion } from './charts/chart-theme';
export type { ChartMotion } from './charts/chart-theme';

/* Formatting, motion helpers, page parts, the command palette and shortcuts. */
export {
  DOT,
  MINUS,
  NBSP,
  formatAxisPercent,
  formatDate,
  formatDateTime,
  formatDays,
  formatFigure,
  formatMonth,
  formatMonthShort,
  formatPercent,
  formatPercentTrim,
  formatRelative,
  formatShortDate,
  formatTimeZone,
  defaultTimeZone,
  setDefaultTimeZone,
  threeLetterMonth,
} from './lib/format';
export type { DateFormatOptions, FigureFormat } from './lib/format';
export { canAnimateRich } from './lib/motion';
export { CountOf, Figure } from './components/figure/figure';
export type { CountOfProps, FigureAnimation, FigureProps } from './components/figure/figure';
export { canViewTransition, runViewTransition, useViewTransition } from './lib/view-transition';
export type { SharedElements, SharedName, ViewTransitionOptions } from './lib/view-transition';
export type { ToastAction, ToastCloseReason } from './components/toast/toast-item';
export type { RowGroup } from './components/data-table/types';
export { StatusLensProvider, inLens, lettersOf, useStatusLens } from './lib/status-lens';
export type { StatusLensProviderProps, StatusLensState } from './lib/status-lens';
export { TitleBlock } from './components/title-block/title-block';
export type { TitleBlockCell, TitleBlockProps } from './components/title-block/title-block';
export { LifecycleTrack } from './components/lifecycle-track/lifecycle-track';
export type { LifecycleNode, LifecycleTrackProps } from './components/lifecycle-track/lifecycle-track';
export { ChartSkeleton } from './components/feedback/skeleton-layouts';
export type { ChartSkeletonKind } from './charts/chart-container';
export { CommandPalette } from './components/command-palette/command-palette';
export type { CommandPaletteProps } from './components/command-palette/command-palette';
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
export type { TableSelection } from './components/data-table/types';
export { Menu } from './components/menu/menu';
export type { MenuItem, MenuProps } from './components/menu/menu';
export { TypeToArm, armProgress } from './components/type-to-arm/type-to-arm';
export type { TypeToArmProps } from './components/type-to-arm/type-to-arm';

export * from './components/project-photo';
export { OnSurfaceContext, useOnSurface } from './lib/surface';

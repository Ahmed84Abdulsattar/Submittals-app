import { Button } from '../components/button/button';

export interface ShowAllProps {
  open: boolean;
  count: number;
  onToggle: () => void;
  /** What is counted: "projects" reads "Show all 100 projects" instead of "Show all (100)". */
  noun?: string;
}

/** "Show all (n)" / "Show fewer": a tertiary pill with a chevron (rotated when open). Expands in place, never a modal. */
export function ShowAll(props: ShowAllProps) {
  const all = props.noun === undefined ? `Show all (${props.count})` : `Show all ${props.count} ${props.noun}`;
  return (
    <Button
      variant="tertiary"
      size="sm"
      className="mt-3"
      aria-expanded={props.open}
      trailingIcon={props.open ? 'chevron-up' : 'chevron-down'}
      onClick={props.onToggle}
    >
      {props.open ? 'Show fewer' : all}
    </Button>
  );
}

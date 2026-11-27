import { Button } from '../components/button/button';

/** "Show all (n)" / "Show fewer": a tertiary pill with a chevron (rotated when open). Expands in place, never a modal. */
export function ShowAll(props: { open: boolean; count: number; onToggle: () => void }) {
  return (
    <Button
      variant="tertiary"
      size="sm"
      className="mt-3"
      aria-expanded={props.open}
      trailingIcon={props.open ? 'chevron-up' : 'chevron-down'}
      onClick={props.onToggle}
    >
      {props.open ? 'Show fewer' : `Show all (${props.count})`}
    </Button>
  );
}

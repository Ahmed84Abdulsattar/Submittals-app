import type { Submittal } from '@innovo/contracts';
import { Icon, Tooltip, type IconName } from '@innovo/ui';
import { registerMessages } from '../messages';

const text = registerMessages.markers;

/** The table shows at most this many marker icons; the others are counted ("+1") and still read out. */
const SHOWN = 2;

interface Marker {
  key: string;
  icon: IconName;
  label: string;
  hint: string;
}

/** The markers of a row, most important first: what changes how the row counts, then where it comes from. */
export function markersOf(s: Submittal): Marker[] {
  const corrected = s.corrections.filter((c) => c.status === 'ACTIVE' || c.status === 'CONFLICT').length;
  const all: (Marker | false)[] = [
    s.revisionState === 'S' && { key: 'S', icon: 'layers', label: text.superseded, hint: text.supersededHint },
    s.revisionState === 'X' && { key: 'X', icon: 'ban', label: text.terminated, hint: text.terminatedHint },
    s.correctedInApp && { key: 'corrected', icon: 'pencil', label: text.corrected(corrected), hint: text.correctedHint },
    s.removedFromSource && { key: 'removed', icon: 'ban', label: text.removed, hint: text.removedHint },
    s.retired && { key: 'retired', icon: 'lock', label: text.retired, hint: text.retiredHint },
    s.source === 'LEGACY' && { key: 'legacy', icon: 'history', label: text.legacy, hint: text.legacyHint },
  ];
  return all.filter((m): m is Marker => m !== false);
}

function MarkerIcon({ marker }: { marker: Marker }) {
  return (
    <Tooltip content={`${marker.label}: ${marker.hint}`}>
      <span data-marker={marker.key} className="inline-flex text-fg-muted">
        <Icon name={marker.icon} size={16} />
        <span className="sr-only">{marker.label}</span>
      </span>
    </Tooltip>
  );
}

/**
 * The row's markers in the register table as 16 px icons, at most two, with the word in a tooltip and for screen
 * readers; the drawer and the revision ribbon keep the full tags.
 */
export function MarkerIcons({ submittal }: { submittal: Submittal }) {
  const markers = markersOf(submittal);
  if (markers.length === 0) return null;
  const rest = markers.slice(SHOWN);
  return (
    <span data-testid="row-markers" className="inline-flex items-center gap-1.5">
      {markers.slice(0, SHOWN).map((m) => (
        <MarkerIcon key={m.key} marker={m} />
      ))}
      {rest.length > 0 && (
        <Tooltip content={rest.map((m) => m.label).join(', ')}>
          <span className="text-xs font-medium text-fg-muted">
            <span aria-hidden="true">{text.more(rest.length)}</span>
            {rest.map((m) => (
              <span key={m.key} className="sr-only">
                {m.label}
              </span>
            ))}
          </span>
        </Tooltip>
      )}
    </span>
  );
}

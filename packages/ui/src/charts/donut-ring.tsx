import { useState } from 'react';
import { cx } from '../lib/cx';
import { canAnimateRich } from '../lib/motion';
import { inLens, lettersOf, useStatusLens } from '../lib/status-lens';
import { useTweenedValues } from '../lib/use-tween';
import { motionTimings } from '../tokens';
import { chartColor } from './chart-theme';
import type { DonutSlice } from './donut-slice';
import {
  CENTRE,
  LABEL_R,
  MIN_LABEL_DEGREES,
  RING_R,
  RING_W,
  VIEW,
  arcPath,
  arcsOf,
  pointAt,
  type Arc,
} from './donut-geometry';

export interface Hover {
  active: number | null;
  onActive: (i: number | null) => void;
}

function SweepMask({ id }: { id: string }) {
  return (
    <mask id={id}>
      <circle
        cx={CENTRE}
        cy={CENTRE}
        r={RING_R}
        fill="none"
        stroke="white"
        strokeWidth={RING_W + 8}
        pathLength={100}
        transform={`rotate(-90 ${CENTRE} ${CENTRE})`}
        className="ui-donut-sweep"
      />
    </mask>
  );
}

type Dim = 'hover' | 'lens' | false;

function ArcPath(props: { arc: Arc; count: number; slice: DonutSlice; dim: Dim } & Hover) {
  const { arc, count, slice, dim, onActive } = props;
  return (
    <path
      d={arcPath(arc, count)}
      fill="none"
      stroke={chartColor[slice.color]}
      strokeWidth={RING_W}
      onPointerEnter={() => onActive(arc.index)}
      className={cx('ui-lens-mark', dim === 'hover' && 'opacity-40', dim === 'lens' && 'ui-lens-out')}
    />
  );
}

/** Lens first (24 %), then the local hover (40 %). */
function dimOf(slice: DonutSlice, index: number, active: number | null, lens: readonly string[] | null): Dim {
  if (!inLens(lens, slice.code)) return 'lens';
  return active !== null && active !== index && !lens ? 'hover' : false;
}

function Letter({ arc, code }: { arc: Arc; code: string }) {
  const p = pointAt(arc.mid, LABEL_R);
  return (
    <text
      x={p.x}
      y={p.y}
      textAnchor="middle"
      dominantBaseline="central"
      className="ui-letter-in fill-fg text-xs font-medium"
    >
      {code}
    </text>
  );
}

export function Ring({ data, active, onActive, maskId }: { data: readonly DonutSlice[]; maskId: string } & Hover) {
  // v4: on update the arcs' angles tween (420 ms --ease-move) instead of jumping.
  const [rich] = useState(canAnimateRich);
  const values = useTweenedValues(data.map((d) => d.value), rich, motionTimings.arc);
  const arcs = arcsOf(values);
  const lens = useStatusLens();
  const enter = (i: number | null) => {
    if (i === active) return;
    onActive(i);
    lens?.hover(i === null ? null : lettersOf(data[i]?.code));
  };
  return (
    <svg viewBox={`0 0 ${VIEW} ${VIEW}`} aria-hidden="true" className="size-full">
      <SweepMask id={maskId} />
      <g mask={`url(#${maskId})`} onPointerLeave={() => enter(null)}>
        {arcs.map((arc) => {
          const slice = data[arc.index];
          const dim = slice ? dimOf(slice, arc.index, active, lens?.lens ?? null) : false;
          return (
            slice && (
              <ArcPath
                key={slice.label}
                {...{ arc, slice, dim, active }}
                onActive={enter}
                count={arcs.length}
              />
            )
          );
        })}
      </g>
      <Letters arcs={arcs} data={data} />
    </svg>
  );
}

/** Outside letters for arcs wide enough; they move with their arc while the angles tween. */
function Letters({ arcs, data }: { arcs: readonly Arc[]; data: readonly DonutSlice[] }) {
  return arcs.map((arc) => {
    const code = data[arc.index]?.code;
    return code && arc.degrees >= MIN_LABEL_DEGREES ? <Letter key={code} arc={arc} code={code} /> : null;
  });
}


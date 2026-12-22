import { useState } from 'react';
import { cx } from '../lib/cx';
import { canAnimateRich } from '../lib/motion';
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

function ArcPath(props: { arc: Arc; count: number; slice: DonutSlice; dim: boolean } & Hover) {
  const { arc, count, slice, dim, onActive } = props;
  return (
    <path
      d={arcPath(arc, count)}
      fill="none"
      stroke={chartColor[slice.color]}
      strokeWidth={RING_W}
      onPointerEnter={() => onActive(arc.index)}
      className={cx('ui-dim-mark', dim && 'opacity-40')}
    />
  );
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
  const enter = (i: number | null) => {
    if (i !== active) onActive(i);
  };
  return (
    <svg viewBox={`0 0 ${VIEW} ${VIEW}`} aria-hidden="true" className="size-full">
      <SweepMask id={maskId} />
      <g mask={`url(#${maskId})`} onPointerLeave={() => enter(null)}>
        {arcs.map((arc) => {
          const slice = data[arc.index];
          // While one arc is hovered the others drop to 40 %.
          const dim = active !== null && active !== arc.index;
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


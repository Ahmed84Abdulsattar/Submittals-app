import { Canvas } from '../canvas/canvas';

/** Kept for callers that still render <Aura />: it is the Canvas. The root layout mounts it once; never render both. */
export function Aura() {
  return <Canvas />;
}

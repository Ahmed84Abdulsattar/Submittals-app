import { Canvas } from '../canvas/canvas';

/**
 * Kept for callers that still render <Aura />: it is the v3 Canvas now (mesh, top light, rings, grain). The root
 * layout should mount `Canvas` once; do not render both.
 */
export function Aura() {
  return <Canvas />;
}

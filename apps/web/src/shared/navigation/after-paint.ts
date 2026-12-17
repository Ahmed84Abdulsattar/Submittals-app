/**
 * Runs `work` once the screen shows what was just set. A choice in a picker redraws a whole page of figures: started in
 * the same task, that work can hold back the one frame that shows the choice itself.
 */
export function afterPaint(work: () => void): void {
  requestAnimationFrame(() => setTimeout(work, 0));
}

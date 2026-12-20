/* ═══════════════════════════════════════════════════════════════════
   scene-motion.js — Independent Unit Lift & Settle Spring Physics
   Gives every object a subtle, weighty vertical lift when picked up
   and a cushioned landing settle when released — zero rigid snapping,
   zero idle frame cost once springs reach rest.
   ═══════════════════════════════════════════════════════════════════ */

/**
 * Creates a lightweight per-unit damped spring tracker for vertical lift.
 */
export function createSpringTracker() {
  const springs = new Map(); // unit -> { y, v, target }

  function setTarget(unit, targetY) {
    if (!unit) return;
    let s = springs.get(unit);
    if (!s) {
      s = { y: 0, v: 0, target: targetY };
      springs.set(unit, s);
    } else {
      s.target = targetY;
    }
  }

  function getOffset(unit) {
    const s = springs.get(unit);
    return s ? s.y : 0;
  }

  function hasActive() {
    return springs.size > 0;
  }

  /**
   * Advances all active springs with a critically-damped feel.
   * Calls applyFn(unit, liftOffset) only for units that moved.
   * Returns true if any unit moved this frame.
   */
  function step(dt, applyFn) {
    if (!springs.size || !(dt > 0)) return false;
    const clampedDt = Math.min(0.05, dt);
    const stiffness = 210;
    const damping = 22;
    let anyMoved = false;

    for (const [unit, s] of springs) {
      const disp = s.target - s.y;
      const accel = disp * stiffness - s.v * damping;
      s.v += accel * clampedDt;
      s.y += s.v * clampedDt;

      if (Math.abs(s.target - s.y) < 0.002 && Math.abs(s.v) < 0.004) {
        s.y = s.target;
        s.v = 0;
        if (typeof applyFn === 'function') applyFn(unit, s.y);
        if (s.target === 0) springs.delete(unit);
        anyMoved = true;
      } else {
        if (typeof applyFn === 'function') applyFn(unit, s.y);
        anyMoved = true;
      }
    }
    return anyMoved;
  }

  function clear() {
    springs.clear();
  }

  return { setTarget, getOffset, hasActive, step, clear };
}

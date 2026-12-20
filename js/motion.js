// Small motion helpers. Everything here is skipped when the reader asks for reduced motion.

export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const running = new WeakMap();

/** Count a number shown in `node` from `from` to `to`, with a strong ease-out. */
export function countUp(node, from, to, fmt, ms = 900) {
  cancelAnimationFrame(running.get(node));
  if (reducedMotion() || from === to) { node.textContent = fmt(to); return; }
  const start = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - start) / ms);
    const e = 1 - (1 - k) ** 4;
    node.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) running.set(node, requestAnimationFrame(step));
  };
  running.set(node, requestAnimationFrame(step));
}

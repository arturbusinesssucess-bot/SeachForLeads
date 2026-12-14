const transitions = new WeakMap();
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const presets = {
  view: { duration: 220, offsetY: 8, scale: 0.995, easing: "cubic-bezier(.2,.8,.2,1)" },
  panel: { duration: 170, offsetY: 6, scale: 0.99, easing: "cubic-bezier(.2,.8,.2,1)" },
  popover: { duration: 160, offsetY: -5, scale: 0.985, easing: "cubic-bezier(.2,.8,.2,1)" },
};

export function animatePresence(element, visible, kind = "panel") {
  if (!(element instanceof HTMLElement)) return Promise.resolve();
  const current = transitions.get(element);
  const isVisible = current ? current.visible : !element.hidden;
  if (isVisible === visible) return current?.completion ?? Promise.resolve();
  current?.animation?.cancel();
  const transition = { visible, animation: null };
  transitions.set(element, transition);
  if (visible) { element.hidden = false; element.inert = false; }
  else element.inert = true;
  const preset = presets[kind] || presets.panel;
  if (reducedMotion.matches || typeof element.animate !== "function") {
    element.hidden = !visible;
    element.inert = false;
    return Promise.resolve();
  }
  const offset = visible ? preset.offsetY : -preset.offsetY;
  const start = visible
    ? { opacity: 0, transform: `translateY(${preset.offsetY}px) scale(${preset.scale})` }
    : { opacity: 1, transform: "translateY(0) scale(1)" };
  const end = visible
    ? { opacity: 1, transform: "translateY(0) scale(1)" }
    : { opacity: 0, transform: `translateY(${offset}px) scale(${preset.scale})` };
  const animation = element.animate([start, end], { duration: preset.duration, easing: preset.easing, fill: "both" });
  transition.animation = animation;
  transition.completion = animation.finished.catch(() => {}).then(() => {
    if (transitions.get(element) !== transition) return;
    animation.cancel();
    transition.animation = null;
    element.hidden = !visible;
    element.inert = false;
  });
  return transition.completion;
}
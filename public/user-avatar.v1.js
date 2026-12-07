const GRADIENTS = [
  ["#7cf66b", "#b6ffa1", "#10c977"], ["#ff7695", "#ffd0dc", "#ef426f"], ["#d9f53d", "#f2ff9c", "#8bca18"],
  ["#8563ff", "#d1c0ff", "#5d42db"], ["#32e85a", "#b5ffb1", "#00a56a"], ["#8df0c1", "#d7ffe8", "#40c98a"],
  ["#f04bea", "#ffc3fa", "#ad36d4"], ["#ffbd4a", "#fff0a8", "#f27b23"], ["#46d9ff", "#b6f3ff", "#3686ff"],
  ["#ff795e", "#ffd1b0", "#e54b69"], ["#36d7b7", "#b6ffdf", "#179fbd"], ["#bd7cff", "#f1c1ff", "#7046e8"],
  ["#f7e64b", "#fff8ae", "#f39a38"], ["#5e9bff", "#c4ddff", "#4d55da"], ["#ff73c2", "#ffd0e9", "#c445ed"],
  ["#54e6a1", "#d1ff9c", "#25a8aa"], ["#fd765b", "#ffe17e", "#f04b79"], ["#7b84ff", "#d1bcff", "#ab4cff"],
  ["#34c9ff", "#d2f8ff", "#31a5d6"], ["#c1f54d", "#e5ffad", "#4dc67a"], ["#ff8d61", "#ffd4a9", "#c94cba"],
  ["#6bf0df", "#d2fff1", "#4d9fff"], ["#ffc45f", "#ffefbc", "#ea6b9f"], ["#95e958", "#e5ffad", "#6b70ed"],
  ["#fd83a4", "#ffe0c2", "#a847d9"], ["#46e4cc", "#c3fbff", "#735bff"], ["#8bd3ff", "#d5e7ff", "#bc8cff"],
];

function initialIndex(identity) {
  const initial = String(identity || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").charAt(0).toUpperCase();
  const index = initial.charCodeAt(0) - 65;
  return index >= 0 && index < 26 ? index : 26;
}

export function setAvatarGradient(element, identity) {
  if (!element) return;
  const [start, middle, end] = GRADIENTS[initialIndex(identity)];
  element.textContent = "";
  element.setAttribute("aria-hidden", "true");
  element.style.setProperty("--avatar-gradient", `linear-gradient(135deg, ${start} 0%, ${middle} 48%, ${end} 100%)`);
  element.classList.add("avatar-gradient");
}

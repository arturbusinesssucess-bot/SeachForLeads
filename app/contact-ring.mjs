export function contactRingPath(rate) {
  if (!Number.isFinite(rate) || rate <= 0) return "";

  const radius = 44;
  const start = "99 55";
  if (rate >= 100) {
    return `M ${start} A ${radius} ${radius} 0 1 1 11 55 A ${radius} ${radius} 0 1 1 ${start}`;
  }

  const angle = rate / 100 * 2 * Math.PI;
  const capAngle = Math.asin(4.5 / radius);
  const point = (at) => `${(55 + radius * Math.cos(at)).toFixed(3)} ${(55 + radius * Math.sin(at)).toFixed(3)}`;
  if (angle <= capAngle * 2) {
    const center = point(angle / 2);
    return `M ${center} L ${center}`;
  }

  const sweep = angle - capAngle * 2;
  return `M ${point(capAngle)} A ${radius} ${radius} 0 ${sweep > Math.PI ? 1 : 0} 1 ${point(angle - capAngle)}`;
}

// The two segments of the donut, with a visible gap between their round ends.
export function contactRingSegments(rate) {
  const full = contactRingPath(100);
  if (!Number.isFinite(rate) || rate <= 0) return { filled: "", rest: full };
  if (rate >= 100) return { filled: full, rest: "" };

  const radius = 44;
  const pad = 11.5 / radius;
  const turn = 2 * Math.PI;
  const split = Math.min(turn - 2 * pad, Math.max(2 * pad, rate / 100 * turn));
  const point = (at) => `${(55 + radius * Math.cos(at)).toFixed(3)} ${(55 + radius * Math.sin(at)).toFixed(3)}`;
  const arc = (from, to) => {
    const start = from + pad;
    const end = to - pad;
    if (end - start < 0.001) return `M ${point((from + to) / 2)} L ${point((from + to) / 2)}`;
    return `M ${point(start)} A ${radius} ${radius} 0 ${end - start > Math.PI ? 1 : 0} 1 ${point(end)}`;
  };
  return { filled: arc(0, split), rest: arc(split, turn) };
}

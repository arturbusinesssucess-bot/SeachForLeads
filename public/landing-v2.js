const root = document.documentElement;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;

// revelar ao rolar
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      target.classList.add("in");
      io.unobserve(target);
    }
  }, { threshold: 0.12, rootMargin: "0px 0px -48px 0px" });
  root.classList.add("lx-js");
  document.querySelectorAll("[data-rv]").forEach((el) => io.observe(el));
}

// inclinação das telas conforme a rolagem
const screens = [...document.querySelectorAll(".lx-screen")];
const hovering = new WeakSet();
let queued = false;
function onScroll() {
  queued = false;
  if (still) return;
  for (const screen of screens) {
    if (hovering.has(screen)) continue;
    const box = screen.parentElement.getBoundingClientRect();
    const away = Math.min(1, Math.max(0, (box.top - innerHeight * 0.2) / (innerHeight * 0.8)));
    screen.style.setProperty("--rx", `${(away * 14).toFixed(2)}deg`);
  }
}
addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true });
onScroll();

if (fine && !still) {
  for (const screen of screens) {
    screen.addEventListener("pointermove", (e) => {
      const r = screen.getBoundingClientRect();
      hovering.add(screen);
      screen.style.setProperty("--ry", `${(((e.clientX - r.left) / r.width - 0.5) * 6).toFixed(2)}deg`);
      screen.style.setProperty("--rx", `${((0.5 - (e.clientY - r.top) / r.height) * 5).toFixed(2)}deg`);
    });
    screen.addEventListener("pointerleave", () => {
      hovering.delete(screen);
      screen.style.setProperty("--ry", "0deg");
      screen.style.setProperty("--rx", "0deg");
    });
  }
}
// a busca do topo escreve exemplos, um de cada vez
const typed = document.querySelector("#lx-typed");
if (typed && !still) {
  const queries = [typed.textContent, "academias em Curitiba, PR", "pet shops em Recife, PE", "imobiliárias em Goiânia, GO"];
  let query = 0, length = queries[0].length, step = -1;
  const type = () => {
    length += step;
    typed.textContent = queries[query].slice(0, length);
    let wait = step > 0 ? 55 : 22;
    if (length === queries[query].length) { step = -1; wait = 2200; }
    if (length === 0) { step = 1; query = (query + 1) % queries.length; wait = 350; }
    setTimeout(type, wait);
  };
  setTimeout(type, 2600);
}

// mapa de pontos do Brasil, amostrado da imagem do próprio projeto
const canvas = document.querySelector("#lx-map");
if (canvas) {
  const ctx = canvas.getContext("2d");
  const image = new Image();
  let dots = [], pins = [], size = 0, frame = 0, visible = true, lastPin = 0;
  const mouse = { x: -999, y: -999 };

  function build() {
    size = canvas.clientWidth;
    if (!size || !image.naturalWidth) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = 300;
    const probe = document.createElement("canvas");
    probe.width = probe.height = n;
    const p = probe.getContext("2d", { willReadFrequently: true });
    p.drawImage(image, 0, 0, n, n);
    const data = p.getImageData(0, 0, n, n).data;
    const step = size < 420 ? 6 : 5;
    dots = [];
    for (let y = 0; y + step <= n; y += step) {
      for (let x = 0; x + step <= n; x += step) {
        // a linha azul da imagem marca as divisas
        let inside = 0, blue = 0;
        for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) {
          const i = ((y + dy) * n + x + dx) * 4;
          if (data[i + 3] < 160) continue;
          inside++;
          if (data[i + 2] > 75) blue++;
        }
        if (inside > (step * step) / 2) dots.push({ x: ((x + step / 2) / n) * size, y: ((y + step / 2) / n) * size, edge: blue > step });
      }
    }
    pins = [];
    draw(performance.now());
  }

  function draw(now) {
    ctx.clearRect(0, 0, size, size);
    const sweep = still ? -999 : ((now / 3800) % 1) * size * 1.5 - size * 0.25;
    for (const d of dots) {
      const wave = Math.max(0, 1 - Math.abs(d.x + d.y * 0.45 - sweep * 1.2) / 70);
      const near = Math.max(0, 1 - Math.hypot(d.x - mouse.x, d.y - mouse.y) / 90);
      const glow = Math.max(wave, near);
      ctx.fillStyle = d.edge
        ? `rgba(124,196,255,${0.72 + glow * 0.28})`
        : `rgba(${70 + glow * 120},${110 + glow * 130},${200 + glow * 55},${0.34 + glow * 0.62})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, (d.edge ? 1.7 : 1.35) + glow * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (dots.length && !still && now - lastPin > 520) {
      lastPin = now;
      const d = dots[(Math.random() * dots.length) | 0];
      pins.push({ x: d.x, y: d.y, born: now });
    }
    if (still) pins = dots.filter((_, i) => i % 97 === 11).map((d) => ({ x: d.x, y: d.y, born: now - 900 }));
    else pins = pins.filter((pin) => now - pin.born < 3200);
    for (const pin of pins) {
      const age = Math.max(0, (now - pin.born) / 3200);
      const alpha = Math.min(1, age * 8) * (1 - Math.max(0, age - 0.7) / 0.3);
      ctx.strokeStyle = `rgba(111,240,194,${Math.max(0, 1 - age * 1.6) * 0.8})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 4 + age * 42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(111,240,194,${Math.max(0, alpha)})`;
      ctx.shadowColor = "#6ff0c2";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function loop(now) {
    frame = 0;
    if (!visible || document.hidden) return;
    draw(now);
    frame = requestAnimationFrame(loop);
  }
  const start = () => { if (!still && !frame && visible && !document.hidden) frame = requestAnimationFrame(loop); };

  image.onload = () => { build(); start(); };
  image.src = "/public/mapa-brasil-regioes.v2.png";
  new ResizeObserver(() => { if (Math.abs(canvas.clientWidth - size) > 1) build(); }).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; start(); }).observe(canvas);
  document.addEventListener("visibilitychange", start);
  if (fine) {
    canvas.addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
    });
    canvas.addEventListener("pointerleave", () => { mouse.x = mouse.y = -999; });
  }
}

import { useEffect, useRef } from "react";

/**
 * Cosmic click layer — a living part of the background.
 *
 * Clicking an empty area of the page (never a button, link, card, input, chat
 * message or panel) condenses a celestial body right under the cursor:
 *   - odd clicks: a ringed / banded planet with an orbiting moon,
 *   - even clicks: a black hole with a glowing accretion disk and photon ring.
 * Clicking the body again destroys it in an implosion + energy burst.
 *
 * Bodies live on their own canvas between the ambient backdrop (z 0) and the
 * page content (z 10), so they sit *in* the scene behind text and cards.
 * Disabled for `prefers-reduced-motion`, pauses when the tab is hidden, and
 * never captures pointer events.
 */

type BodyKind = "planet" | "blackhole";

type DiskParticle = {
  a0: number;
  band: number;
  speed: number;
  size: number;
  tone: 0 | 1 | 2;
  alpha: number;
};

type Body = {
  id: number;
  kind: BodyKind;
  x: number;
  y: number;
  r: number;
  born: number;
  diedAt: number;
  dying: boolean;
  phase: number;
  seed: number;
  palette: number;
  ringed: boolean;
  tilt: number;
  hover: number;
  disk: DiskParticle[];
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
  tone: 0 | 1 | 2;
  drag: number;
};

type Wave = {
  x: number;
  y: number;
  life: number;
  max: number;
  from: number;
  to: number;
  width: number;
  alpha: number;
};

const TAU = Math.PI * 2;
const MAX_BODIES = 6;

const TONES = ["69,182,255", "22,119,255", "226,244,255"] as const;

const PLANET_PALETTES = [
  {
    core: "#2f8fff",
    mid: "#11409c",
    deep: "#030b24",
    light: "#bfe6ff",
    bandA: "rgba(150,214,255,0.34)",
    bandB: "rgba(8,28,74,0.42)",
    glow: "69,182,255",
    ringFront: "rgba(190,232,255,0.82)",
    ringBack: "rgba(69,182,255,0.3)",
    sparkTone: 0 as 0 | 1 | 2,
  },
  {
    core: "#5bc6ff",
    mid: "#0f4a86",
    deep: "#03101f",
    light: "#e2f6ff",
    bandA: "rgba(190,236,255,0.32)",
    bandB: "rgba(6,35,66,0.42)",
    glow: "120,210,255",
    ringFront: "rgba(215,244,255,0.8)",
    ringBack: "rgba(90,190,255,0.3)",
    sparkTone: 2 as 0 | 1 | 2,
  },
  {
    core: "#5f86ff",
    mid: "#1b2f9e",
    deep: "#050a28",
    light: "#d6e2ff",
    bandA: "rgba(170,195,255,0.3)",
    bandB: "rgba(10,16,64,0.42)",
    glow: "110,150,255",
    ringFront: "rgba(200,220,255,0.8)",
    ringBack: "rgba(110,150,255,0.3)",
    sparkTone: 1 as 0 | 1 | 2,
  },
];

const SPRITES = new Map<string, HTMLCanvasElement>();

function glowSprite(rgb: string): HTMLCanvasElement {
  const hit = SPRITES.get(rgb);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.22, `rgba(${rgb},0.82)`);
  grad.addColorStop(0.52, `rgba(${rgb},0.22)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  SPRITES.set(rgb, c);
  return c;
}

function seeded(seed: number) {
  let s = (Math.floor(seed * 1e9) + 1013904223) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const easeOutBack = (k: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};
const easeInCubic = (k: number) => k * k * k;
const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);
const easeInQuad = (k: number) => k * k;

/** Elements where a background click must never spawn a body. */
const BLOCKED_SELECTOR = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "option",
  "label",
  "summary",
  "[role='button']",
  "[role='link']",
  "[role='menuitem']",
  "[role='option']",
  "[role='tab']",
  "[role='switch']",
  "[role='checkbox']",
  "[role='radio']",
  "[role='slider']",
  "[role='combobox']",
  "[role='dialog']",
  "[role='alertdialog']",
  "[role='log']",
  "[aria-modal='true']",
  "[contenteditable='true']",
  "[contenteditable='']",
  "[data-fx-no-cosmos]",
  "dialog",
  "form",
  "aside",
  "nav",
  "header",
  "footer",
  ".glass-card",
  "[data-magnetic]",
  "[data-fx-card]",
  ".portal-root",
  ".fx-ripple-host",
  ".composer-shell",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "li",
  "pre",
  "code",
  "blockquote",
  "table",
  "ul",
  "ol",
].join(", ");

function isBlockedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  return target.closest(BLOCKED_SELECTOR) !== null;
}

function hitRadius(b: Body): number {
  if (b.kind === "blackhole") return b.r * 1.6;
  return b.r * (b.ringed ? 1.36 : 1.18);
}

function makeDisk(seed: number): DiskParticle[] {
  const rand = seeded(seed + 0.137);
  const list: DiskParticle[] = [];
  for (let i = 0; i < 64; i++) {
    const band = 0.58 + rand() * 0.85;
    list.push({
      a0: rand() * TAU,
      band,
      speed: (0.55 + rand() * 0.45) * (band < 0.85 ? 1.3 : 0.85),
      size: 0.55 + rand() * 0.95,
      tone: rand() < 0.5 ? 0 : rand() < 0.62 ? 1 : 2,
      alpha: 0.4 + rand() * 0.55,
    });
  }
  return list;
}

export function CosmosLayer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof window.matchMedia !== "function") return;
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = reducedQuery.matches;
    if (reduced) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const bodies: Body[] = [];
    const sparks: Spark[] = [];
    const waves: Wave[] = [];
    let nextId = 1;
    let spawnSeq = 0;
    let hoverId = 0;

    let raf = 0;
    let last = 0;
    let lastDraw = 0;
    let pendingDt = 0;

    const nowSec = () => performance.now() / 1000;

    function setupCanvas() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, width < 768 ? 1.35 : 1.75);
      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Keep existing bodies inside the viewport after a resize.
      for (const b of bodies) {
        b.x = clamp(b.x, b.r, Math.max(b.r, width - b.r));
        b.y = clamp(b.y, b.r, Math.max(b.r, height - b.r));
      }
    }

    function emitSparks(b: Body, count: number, power: number) {
      const pal = b.kind === "planet" ? PLANET_PALETTES[b.palette]! : null;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * TAU;
        const speed = (b.kind === "blackhole" ? 70 : 55) * power + Math.random() * 260 * power;
        const tone: 0 | 1 | 2 =
          Math.random() < 0.5 ? (pal?.sparkTone ?? 0) : Math.random() < 0.6 ? 0 : 2;
        sparks.push({
          x: b.x + Math.cos(angle) * b.r * 0.4,
          y: b.y + Math.sin(angle) * b.r * 0.4,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          max: 0.4 + Math.random() * 0.5,
          r: 0.8 + Math.random() * 1.6,
          tone,
          drag: 2.4 + Math.random() * 2,
        });
      }
      if (sparks.length > 240) sparks.splice(0, sparks.length - 240);
    }

    function ensureLoop() {
      if (!raf && !document.hidden && !reduced) {
        last = 0;
        lastDraw = 0;
        pendingDt = 0;
        raf = requestAnimationFrame(frame);
      }
    }

    function destroyBody(b: Body, t: number, quiet = false) {
      if (b.dying) return;
      b.dying = true;
      b.diedAt = t;
      if (quiet) {
        waves.push({
          x: b.x,
          y: b.y,
          life: 0,
          max: 0.5,
          from: b.r * 0.7,
          to: b.r * 2.4,
          width: 1.2,
          alpha: 0.35,
        });
        return;
      }
      const big = b.kind === "blackhole" ? 5.2 : 3.8;
      waves.push({
        x: b.x,
        y: b.y,
        life: 0,
        max: 0.62,
        from: b.r * 0.5,
        to: b.r * big,
        width: 2,
        alpha: 0.7,
      });
      waves.push({
        x: b.x,
        y: b.y,
        life: 0,
        max: 0.9,
        from: b.r * 0.3,
        to: b.r * (big + 1.6),
        width: 1.1,
        alpha: 0.34,
      });
      emitSparks(b, 40, 1);
      ensureLoop();
    }

    function spawnBody(x: number, y: number, t: number) {
      const alive = bodies.filter((b) => !b.dying);
      if (alive.length >= MAX_BODIES) {
        const oldest = alive[0];
        if (oldest) destroyBody(oldest, t, true);
      }
      const kind: BodyKind = spawnSeq % 2 === 0 ? "planet" : "blackhole";
      spawnSeq += 1;
      const sizeScale = clamp(Math.sqrt((width * height) / (1440 * 900)), 0.68, 1.04);
      const r =
        (kind === "planet" ? 34 + Math.random() * 12 : 24 + Math.random() * 7) * sizeScale;
      const seed = Math.random();
      const body: Body = {
        id: nextId++,
        kind,
        x,
        y,
        r,
        born: t,
        diedAt: 0,
        dying: false,
        phase: Math.random() * TAU,
        seed,
        palette: Math.floor(Math.random() * PLANET_PALETTES.length),
        ringed: kind === "planet" && Math.random() < 0.62,
        tilt:
          kind === "blackhole"
            ? -0.38 + (Math.random() - 0.5) * 0.14
            : -0.32 + (Math.random() - 0.5) * 0.16,
        hover: 0,
        disk: kind === "blackhole" ? makeDisk(seed) : [],
      };
      bodies.push(body);
      waves.push({
        x,
        y,
        life: 0,
        max: 0.62,
        from: r * 0.5,
        to: r * (kind === "blackhole" ? 5.4 : 3.6),
        width: 1.6,
        alpha: 0.55,
      });
      emitSparks(body, 16, 0.55);
      ensureLoop();
    }

    function drawPlanet(c: CanvasRenderingContext2D, b: Body, t: number) {
      const age = Math.max(0, t - b.born);
      const spawn = clamp(age / 0.55, 0, 1);
      const death = b.dying ? clamp((t - b.diedAt) / 0.72, 0, 1) : 0;
      const scale = easeOutBack(spawn) * (1 - easeInCubic(death) * 0.88);
      if (scale <= 0.002) return;
      const alpha = 1 - easeInQuad(death) * 0.96;
      const r = b.r * scale;
      const x = b.x;
      const y = b.y + Math.sin(t * 0.6 + b.phase) * 1.5;
      const pal = PLANET_PALETTES[b.palette]!;
      const flash = 1 - spawn;
      const dyingFlash = death > 0 ? Math.sin(death * Math.PI) : 0;

      c.save();
      c.globalAlpha = alpha;

      // Soft atmosphere glow.
      c.save();
      c.globalCompositeOperation = "lighter";
      const haloR = r * (2.6 + flash * 0.9);
      const halo = c.createRadialGradient(x, y, r * 0.5, x, y, haloR);
      halo.addColorStop(0, `rgba(${pal.glow},${0.34 + flash * 0.22})`);
      halo.addColorStop(0.45, `rgba(${pal.glow},0.1)`);
      halo.addColorStop(1, `rgba(${pal.glow},0)`);
      c.fillStyle = halo;
      c.beginPath();
      c.arc(x, y, haloR, 0, TAU);
      c.fill();
      c.restore();

      const ringRx = r * 1.85;
      const ringRy = r * 0.52;

      // Back half of the ring passes behind the planet.
      if (b.ringed) {
        c.save();
        c.strokeStyle = pal.ringBack;
        c.lineWidth = Math.max(1.4, r * 0.22);
        c.beginPath();
        c.ellipse(x, y, ringRx, ringRy, b.tilt, Math.PI, TAU);
        c.stroke();
        c.restore();
      }

      // Planet sphere.
      c.save();
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.clip();

      const lx = x - r * 0.42;
      const ly = y - r * 0.46;
      const base = c.createRadialGradient(lx, ly, r * 0.08, x, y, r * 1.26);
      base.addColorStop(0, pal.light);
      base.addColorStop(0.22, pal.core);
      base.addColorStop(0.62, pal.mid);
      base.addColorStop(1, pal.deep);
      c.fillStyle = base;
      c.fillRect(x - r, y - r, r * 2, r * 2);

      // Slow rotating bands and a storm spot.
      c.save();
      c.translate(x, y);
      c.rotate(-0.34);
      const drift = t * 0.09 + b.seed * 3;
      for (let i = 0; i < 5; i++) {
        const off = (i - 2) * r * 0.36 + Math.sin(drift * 0.8 + i * 1.7) * r * 0.05;
        const thick = r * (0.14 + ((b.seed * (i + 3)) % 0.1));
        c.fillStyle = i % 2 === 0 ? pal.bandA : pal.bandB;
        c.beginPath();
        c.ellipse(
          Math.sin(drift + i * 2.1) * r * 0.55,
          off,
          r * (1.15 + Math.cos(i * 1.3) * 0.1),
          thick,
          0.05,
          0,
          TAU,
        );
        c.fill();
      }
      const stormX = (((drift * 2.2) % 1.6) - 0.3) * r * 2 - r;
      c.fillStyle = pal.bandA;
      c.globalAlpha = alpha * 0.6;
      c.beginPath();
      c.ellipse(clamp(stormX, -r, r), r * 0.18, r * 0.24, r * 0.12, -0.2, 0, TAU);
      c.fill();
      c.restore();

      // Night side shading.
      const shade = c.createRadialGradient(lx, ly, r * 0.2, x + r * 0.35, y + r * 0.45, r * 1.55);
      shade.addColorStop(0, "rgba(2,6,16,0)");
      shade.addColorStop(0.55, "rgba(2,6,16,0.16)");
      shade.addColorStop(1, "rgba(1,3,10,0.86)");
      c.fillStyle = shade;
      c.fillRect(x - r, y - r, r * 2, r * 2);
      c.restore();

      // Rim light.
      c.save();
      c.lineWidth = Math.max(1, r * 0.07);
      c.strokeStyle = `rgba(190,232,255,${0.5 + flash * 0.3})`;
      c.lineCap = "round";
      c.beginPath();
      c.arc(x, y, r * 0.96, Math.PI * 1.05, Math.PI * 1.72);
      c.stroke();
      c.restore();

      // Front half of the ring.
      if (b.ringed) {
        c.save();
        c.strokeStyle = pal.ringFront;
        c.lineWidth = Math.max(1.6, r * 0.13);
        c.beginPath();
        c.ellipse(x, y, ringRx, ringRy, b.tilt, 0.04, Math.PI - 0.04);
        c.stroke();
        c.strokeStyle = pal.ringBack;
        c.lineWidth = Math.max(1, r * 0.05);
        c.beginPath();
        c.ellipse(x, y, ringRx * 1.16, ringRy * 1.16, b.tilt, 0.1, Math.PI - 0.1);
        c.stroke();
        c.restore();
      }

      // Orbiting moon.
      const ma = t * 0.55 + b.phase;
      const mx = x + Math.cos(ma) * r * 1.55;
      const my = y + Math.sin(ma) * r * 0.62 - r * 0.15;
      c.save();
      c.globalCompositeOperation = "lighter";
      const moonSize = Math.max(7, r * 0.26);
      c.globalAlpha = alpha * 0.9;
      c.drawImage(glowSprite("214,240,255"), mx - moonSize / 2, my - moonSize / 2, moonSize, moonSize);
      c.restore();
      c.globalAlpha = alpha;
      c.fillStyle = "#e8f6ff";
      c.beginPath();
      c.arc(mx, my, Math.max(1.2, r * 0.055), 0, TAU);
      c.fill();

      // Hover highlight ring (signals the body can be clicked to destroy it).
      if (b.hover > 0.01) {
        c.save();
        c.globalCompositeOperation = "lighter";
        c.strokeStyle = `rgba(160,222,255,${(0.1 + 0.5 * b.hover).toFixed(3)})`;
        c.lineWidth = 1.2;
        c.setLineDash([4, 6]);
        c.lineDashOffset = -t * 14;
        c.beginPath();
        c.arc(x, y, Math.max(ringRx * 1.08, r + 14), 0, TAU);
        c.stroke();
        c.restore();
      }

      // Spawn / death flash.
      const burst = flash * 0.5 + dyingFlash * 0.6;
      if (burst > 0.01) {
        c.save();
        c.globalCompositeOperation = "lighter";
        const fr = r * (1.6 + burst * 1.9);
        const fg = c.createRadialGradient(x, y, 0, x, y, fr);
        fg.addColorStop(0, `rgba(226,244,255,${0.5 * burst})`);
        fg.addColorStop(0.4, `rgba(${pal.glow},${0.3 * burst})`);
        fg.addColorStop(1, `rgba(${pal.glow},0)`);
        c.fillStyle = fg;
        c.beginPath();
        c.arc(x, y, fr, 0, TAU);
        c.fill();
        c.restore();
      }

      c.restore();
    }

    function drawDiskHalf(
      c: CanvasRenderingContext2D,
      b: Body,
      t: number,
      x: number,
      y: number,
      r: number,
      rx: number,
      ry: number,
      tilt: number,
      front: boolean,
    ) {
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      c.save();
      c.globalCompositeOperation = "lighter";
      for (const p of b.disk) {
        const a = p.a0 + t * p.speed * (1.5 / p.band);
        const s = Math.sin(a);
        if (front ? s < 0 : s >= 0) continue;
        const ex = Math.cos(a) * rx * p.band;
        const ey = s * ry * p.band;
        const px = x + ex * ct - ey * st;
        const py = y + ex * st + ey * ct;
        const beam = 0.45 + 0.55 * (0.5 - 0.5 * Math.cos(a));
        const size = Math.max(4, r * 0.78 * p.size * (front ? 1 : 0.8));
        c.globalAlpha = p.alpha * beam * (front ? 1 : 0.68);
        c.drawImage(
          glowSprite(TONES[p.tone]),
          px - size / 2,
          py - size / 2,
          size,
          size,
        );
      }
      c.restore();
    }

    function drawBlackHole(c: CanvasRenderingContext2D, b: Body, t: number) {
      const age = Math.max(0, t - b.born);
      const spawn = clamp(age / 0.6, 0, 1);
      const death = b.dying ? clamp((t - b.diedAt) / 0.75, 0, 1) : 0;
      const scale = easeOutBack(spawn) * (1 - easeInCubic(death) * 0.92);
      if (scale <= 0.002) return;
      const alpha = 1 - easeInQuad(death) * 0.95;
      const r = b.r * scale;
      const x = b.x;
      const y = b.y + Math.sin(t * 0.5 + b.phase) * 1.2;
      const tilt = b.tilt;
      const rx = r * 3.05;
      const ry = r * 0.92;
      const flash = 1 - spawn;
      const dyingFlash = death > 0 ? Math.sin(death * Math.PI) : 0;

      c.save();
      c.globalAlpha = alpha;

      // Outer gravitational glow.
      c.save();
      c.globalCompositeOperation = "lighter";
      const haloR = r * (4.6 + flash * 1.3);
      const halo = c.createRadialGradient(x, y, r * 0.8, x, y, haloR);
      halo.addColorStop(0, `rgba(69,182,255,${0.22 + flash * 0.12})`);
      halo.addColorStop(0.35, "rgba(22,119,255,0.08)");
      halo.addColorStop(1, "rgba(22,119,255,0)");
      c.fillStyle = halo;
      c.beginPath();
      c.arc(x, y, haloR, 0, TAU);
      c.fill();

      // Smooth disk glow base.
      c.save();
      c.translate(x, y);
      c.rotate(tilt);
      c.strokeStyle = "rgba(69,182,255,0.3)";
      c.lineWidth = Math.max(1.4, r * 0.16);
      c.beginPath();
      c.ellipse(0, 0, rx, ry, 0, 0, TAU);
      c.stroke();
      c.strokeStyle = "rgba(140,214,255,0.26)";
      c.lineWidth = Math.max(1, r * 0.07);
      c.beginPath();
      c.ellipse(0, 0, rx * 0.78, ry * 0.78, 0, 0, TAU);
      c.stroke();
      c.restore();
      c.restore();

      // Back half of the accretion disk.
      drawDiskHalf(c, b, t, x, y, r, rx, ry, tilt, false);

      // Photon ring + bright halo hugging the horizon.
      c.save();
      c.globalCompositeOperation = "lighter";
      const pr = r * 1.08;
      const pg = c.createRadialGradient(x, y, pr * 0.82, x, y, pr * 1.62);
      pg.addColorStop(0, "rgba(214,240,255,0)");
      pg.addColorStop(0.32, "rgba(120,210,255,0.5)");
      pg.addColorStop(0.5, "rgba(69,182,255,0.22)");
      pg.addColorStop(1, "rgba(69,182,255,0)");
      c.fillStyle = pg;
      c.beginPath();
      c.arc(x, y, pr * 1.62, 0, TAU);
      c.fill();
      c.strokeStyle = "rgba(226,244,255,0.86)";
      c.lineWidth = Math.max(1.1, r * 0.055);
      c.beginPath();
      c.arc(x, y, pr, 0, TAU);
      c.stroke();
      c.restore();

      // Event horizon — pure black disc.
      const eh = c.createRadialGradient(x, y, r * 0.2, x, y, r);
      eh.addColorStop(0, "#000000");
      eh.addColorStop(0.82, "#01030a");
      eh.addColorStop(1, "#041022");
      c.fillStyle = eh;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();

      // Lensed arcs above and below the hole.
      c.save();
      c.globalCompositeOperation = "lighter";
      c.strokeStyle = "rgba(130,208,255,0.42)";
      c.lineWidth = Math.max(1, r * 0.05);
      c.lineCap = "round";
      c.beginPath();
      c.arc(x, y, r * 1.34, -Math.PI * 0.86, -Math.PI * 0.14);
      c.stroke();
      c.strokeStyle = "rgba(69,182,255,0.22)";
      c.beginPath();
      c.arc(x, y, r * 1.34, Math.PI * 0.14, Math.PI * 0.86);
      c.stroke();
      c.restore();

      // Front half of the accretion disk (passes in front of the horizon).
      drawDiskHalf(c, b, t, x, y, r, rx, ry, tilt, true);

      c.save();
      c.globalCompositeOperation = "lighter";
      c.translate(x, y);
      c.rotate(tilt);
      c.strokeStyle = "rgba(214,240,255,0.55)";
      c.lineWidth = Math.max(1, r * 0.035);
      c.lineCap = "round";
      c.beginPath();
      c.ellipse(0, 0, rx * 0.995, ry * 0.995, 0, 0.06, Math.PI - 0.06);
      c.stroke();
      c.restore();

      // Hover highlight ring.
      if (b.hover > 0.01) {
        c.save();
        c.globalCompositeOperation = "lighter";
        c.strokeStyle = `rgba(160,222,255,${(0.1 + 0.5 * b.hover).toFixed(3)})`;
        c.lineWidth = 1.2;
        c.setLineDash([4, 6]);
        c.lineDashOffset = -t * 14;
        c.beginPath();
        c.arc(x, y, Math.max(rx * 1.08, r + 16), 0, TAU);
        c.stroke();
        c.restore();
      }

      // Spawn / death flash.
      const burst = flash * 0.55 + dyingFlash * 0.7;
      if (burst > 0.01) {
        c.save();
        c.globalCompositeOperation = "lighter";
        const fr = r * (2.4 + burst * 3.4);
        const fg = c.createRadialGradient(x, y, 0, x, y, fr);
        fg.addColorStop(0, `rgba(226,244,255,${0.55 * burst})`);
        fg.addColorStop(0.4, `rgba(69,182,255,${0.32 * burst})`);
        fg.addColorStop(1, "rgba(69,182,255,0)");
        c.fillStyle = fg;
        c.beginPath();
        c.arc(x, y, fr, 0, TAU);
        c.fill();
        c.restore();
      }

      c.restore();
    }

    function frame(now: number) {
      raf = 0;
      if (document.hidden || reduced) return;
      if (!last) last = now;
      pendingDt += Math.min((now - last) / 1000, 0.1);
      last = now;
      if (now - lastDraw < 30) {
        raf = requestAnimationFrame(frame);
        return;
      }
      lastDraw = now;
      const dt = Math.min(pendingDt, 0.1);
      pendingDt = 0;
      const t = now / 1000;

      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i]!;
        const target = b.id === hoverId && !b.dying ? 1 : 0;
        b.hover += (target - b.hover) * Math.min(1, dt * 9);
        if (b.dying && t - b.diedAt > 0.8) bodies.splice(i, 1);
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]!;
        s.life += dt;
        if (s.life >= s.max) {
          sparks.splice(i, 1);
          continue;
        }
        const drag = 1 - Math.min(1, s.drag * dt);
        s.vx *= drag;
        s.vy *= drag;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      }

      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i]!;
        w.life += dt;
        if (w.life >= w.max) waves.splice(i, 1);
      }

      const c = ctx!;
      c.clearRect(0, 0, width, height);

      // Expanding energy waves.
      c.save();
      c.globalCompositeOperation = "lighter";
      for (const w of waves) {
        const k = clamp(w.life / w.max, 0, 1);
        const ease = easeOutCubic(k);
        const rad = w.from + (w.to - w.from) * ease;
        const a = (1 - k) * (1 - k) * w.alpha;
        c.strokeStyle = `rgba(69,182,255,${a.toFixed(3)})`;
        c.lineWidth = Math.max(0.4, w.width * (1 - k * 0.7));
        c.beginPath();
        c.arc(w.x, w.y, rad, 0, TAU);
        c.stroke();
        c.strokeStyle = `rgba(22,119,255,${(a * 0.6).toFixed(3)})`;
        c.lineWidth = Math.max(0.5, w.width * 2.1 * (1 - k));
        c.beginPath();
        c.arc(w.x, w.y, rad * 0.93, 0, TAU);
        c.stroke();
      }
      c.restore();

      for (const b of bodies) {
        if (b.kind === "planet") drawPlanet(c, b, t);
        else drawBlackHole(c, b, t);
      }

      // Energy sparks.
      c.save();
      c.globalCompositeOperation = "lighter";
      for (const s of sparks) {
        const k = clamp(s.life / s.max, 0, 1);
        const fade = 1 - k;
        const alpha = fade * fade * 0.9;
        const spr = glowSprite(TONES[s.tone]);
        c.strokeStyle = `rgba(${TONES[s.tone]},${(alpha * 0.55).toFixed(3)})`;
        c.lineWidth = Math.max(0.6, s.r * 0.7);
        c.beginPath();
        c.moveTo(s.x - s.vx * 0.02, s.y - s.vy * 0.02);
        c.lineTo(s.x, s.y);
        c.stroke();
        const size = s.r * (7 + fade * 10);
        c.globalAlpha = alpha;
        c.drawImage(spr, s.x - size / 2, s.y - size / 2, size, size);
      }
      c.restore();

      if (bodies.length || sparks.length || waves.length) {
        raf = requestAnimationFrame(frame);
      } else {
        hoverId = 0;
        c.clearRect(0, 0, width, height);
      }
    }

    function findBodyAt(x: number, y: number): Body | null {
      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i]!;
        if (b.dying) continue;
        if (Math.hypot(x - b.x, y - b.y) <= hitRadius(b) + 6) return b;
      }
      return null;
    }

    function onPointerDown(e: PointerEvent) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (document.hidden || reduced) return;
      const target = e.target instanceof Element ? e.target : null;
      if (isBlockedTarget(target)) return;
      const sel = window.getSelection?.();
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

      const x = e.clientX;
      const y = e.clientY;
      const t = nowSec();
      const hit = findBodyAt(x, y);
      if (hit) {
        destroyBody(hit, t);
        return;
      }
      spawnBody(x, y, t);
    }

    function onPointerMove(e: PointerEvent) {
      if (e.pointerType !== "mouse") return;
      if (!bodies.length) {
        hoverId = 0;
        return;
      }
      const blocked = isBlockedTarget(e.target instanceof Element ? e.target : null);
      const hit = blocked ? null : findBodyAt(e.clientX, e.clientY);
      hoverId = hit ? hit.id : 0;
    }

    function onVisibility() {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else if (bodies.length || sparks.length || waves.length) {
        ensureLoop();
      }
    }

    let resizeTimer = 0;
    function onResize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        setupCanvas();
        if (bodies.length || sparks.length || waves.length) ensureLoop();
      }, 140);
    }

    function onReducedChange(e: MediaQueryListEvent) {
      reduced = e.matches;
      if (reduced) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        bodies.length = 0;
        sparks.length = 0;
        waves.length = 0;
        hoverId = 0;
        ctx!.clearRect(0, 0, width, height);
      }
    }

    setupCanvas();

    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    reducedQuery.addEventListener?.("change", onReducedChange);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      reducedQuery.removeEventListener?.("change", onReducedChange);
    };
  }, []);

  return <canvas ref={canvasRef} className="cosmos-canvas" aria-hidden="true" />;
}

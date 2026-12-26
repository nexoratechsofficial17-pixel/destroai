import { useEffect, useRef } from "react";

/**
 * Living midnight background.
 *
 * Layered, GPU-light and self-contained:
 *  - a subtle looping video haze (generated locally, original, no third-party footage)
 *  - a canvas scene with twinkling stars, slow drifting clouds, three parallax
 *    mountain ridges, aurora-like energy ribbons, floating motes and rare light streaks
 *  - CSS ambient blobs, a faint grid and a mouse-follow glow
 *
 * Everything pauses when the tab is hidden or the user turns Ambient glow off,
 * renders a single static frame for `prefers-reduced-motion`, and never captures
 * pointer events.
 */

type Palette = {
  dark: boolean;
  starRgb: string;
  starAlpha: number;
  cloudRgb: [string, string];
  cloudAlpha: [number, number];
  ridges: { top: string; bottom: string; rim: string }[];
  waveRgb: [string, string];
  waveAlpha: number;
  moteRgb: string;
  streakRgb: string;
};

const DARK_PALETTE: Palette = {
  dark: true,
  starRgb: "214,236,255",
  starAlpha: 0.85,
  cloudRgb: ["69,182,255", "22,119,255"],
  cloudAlpha: [0.075, 0.085],
  ridges: [
    { top: "rgba(18,43,82,0.62)", bottom: "rgba(9,25,51,0.88)", rim: "rgba(69,182,255,0.32)" },
    { top: "rgba(10,29,58,0.86)", bottom: "rgba(5,15,32,0.94)", rim: "rgba(69,182,255,0.22)" },
    { top: "rgba(5,15,32,0.96)", bottom: "rgba(2,5,12,1)", rim: "rgba(69,182,255,0.14)" },
  ],
  waveRgb: ["69,182,255", "22,119,255"],
  waveAlpha: 0.13,
  moteRgb: "120,200,255",
  streakRgb: "190,232,255",
};

const LIGHT_PALETTE: Palette = {
  dark: false,
  starRgb: "22,119,255",
  starAlpha: 0.24,
  cloudRgb: ["255,255,255", "22,119,255"],
  cloudAlpha: [0.5, 0.045],
  ridges: [
    { top: "rgba(176,203,240,0.5)", bottom: "rgba(212,228,248,0.4)", rim: "rgba(22,119,255,0.2)" },
    { top: "rgba(203,222,247,0.62)", bottom: "rgba(228,239,252,0.6)", rim: "rgba(22,119,255,0.16)" },
    { top: "rgba(232,241,252,0.85)", bottom: "rgba(244,249,255,0.95)", rim: "rgba(22,119,255,0.1)" },
  ],
  waveRgb: ["22,119,255", "69,182,255"],
  waveAlpha: 0.075,
  moteRgb: "22,119,255",
  streakRgb: "22,119,255",
};

type Star = { x: number; y: number; r: number; depth: number; phase: number; speed: number };
type Cloud = { x: number; y: number; w: number; h: number; layer: 0 | 1; speed: number; alpha: number; phase: number };
type Mote = { x: number; y: number; r: number; vy: number; drift: number; phase: number; alpha: number; depth: number };
type Streak = { x: number; y: number; len: number; vx: number; vy: number; life: number; max: number };
type RidgeLayer = { path: Path2D; baseRatio: number; amp: number; parX: number; parY: number };

const GLOW_SPRITES = new Map<string, HTMLCanvasElement>();
const CLOUD_SPRITES = new Map<string, HTMLCanvasElement>();

function glowSprite(rgb: string): HTMLCanvasElement {
  let sprite = GLOW_SPRITES.get(rgb);
  if (sprite) return sprite;
  sprite = document.createElement("canvas");
  sprite.width = 64;
  sprite.height = 64;
  const g = sprite.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.25, `rgba(${rgb},0.7)`);
  grad.addColorStop(0.55, `rgba(${rgb},0.18)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  GLOW_SPRITES.set(rgb, sprite);
  return sprite;
}

function cloudSprite(rgb: string): HTMLCanvasElement {
  let sprite = CLOUD_SPRITES.get(rgb);
  if (sprite) return sprite;
  sprite = document.createElement("canvas");
  sprite.width = 256;
  sprite.height = 128;
  const g = sprite.getContext("2d")!;
  g.setTransform(1, 0, 0, 0.5, 0, 32);
  const grad = g.createRadialGradient(128, 64, 0, 128, 64, 128);
  grad.addColorStop(0, `rgba(${rgb},0.9)`);
  grad.addColorStop(0.45, `rgba(${rgb},0.4)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 128);
  // A second offset lobe makes the cloud shape less symmetric.
  const lobe = g.createRadialGradient(168, 56, 0, 168, 56, 78);
  lobe.addColorStop(0, `rgba(${rgb},0.55)`);
  lobe.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = lobe;
  g.fillRect(0, 0, 256, 128);
  CLOUD_SPRITES.set(rgb, sprite);
  return sprite;
}

/** Deterministic pseudo-random generator so the scene is stable across redraws. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function ridgePoint(x: number, height: number, layer: number): number {
  const specs = [
    { base: 0.7, amp: 0.17, f: [0.0018, 0.0046, 0.0105], ph: [0.6, 2.1, 0.3], w: [0.6, 0.28, 0.12] },
    { base: 0.79, amp: 0.15, f: [0.0023, 0.0057, 0.0128], ph: [2.4, 0.7, 1.5], w: [0.58, 0.3, 0.12] },
    { base: 0.9, amp: 0.11, f: [0.0031, 0.0071, 0.0152], ph: [4.1, 1.9, 0.8], w: [0.6, 0.28, 0.12] },
  ][layer]!;
  let h = 0;
  for (let k = 0; k < 3; k++) {
    // 1 - |sin| gives sharp peaks and softer valleys — reads like a mountain ridgeline.
    h += specs.w[k]! * (1 - Math.abs(Math.sin(x * specs.f[k]! + specs.ph[k]!)));
  }
  return height * specs.base - h * height * specs.amp;
}

function buildRidgePath(
  width: number,
  height: number,
  margin: number,
  layer: number,
): { path: Path2D; baseRatio: number; amp: number } {
  const spec = [
    { base: 0.7, amp: 0.17 },
    { base: 0.79, amp: 0.15 },
    { base: 0.9, amp: 0.11 },
  ][layer]!;
  const path = new Path2D();
  const bottom = height + 260;
  const step = 12;
  path.moveTo(-margin, bottom);
  for (let x = -margin; x <= width + margin; x += step) {
    path.lineTo(x, ridgePoint(x, height, layer));
  }
  path.lineTo(width + margin, bottom);
  path.closePath();
  return { path, baseRatio: spec.base, amp: spec.amp };
}

function strokeRidgeRim(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  margin: number,
  layer: number,
) {
  const step = 12;
  ctx.beginPath();
  for (let x = -margin; x <= width + margin; x += step) {
    const y = ridgePoint(x, height, layer);
    if (x === -margin) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

export function AmbientBackdrop() {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!root || !canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const html = document.documentElement;
    const media = (q: string) => (typeof window.matchMedia === "function" ? window.matchMedia(q) : null);
    const reducedQuery = media("(prefers-reduced-motion: reduce)");
    const fineQuery = media("(pointer: fine)");
    let reduced = reducedQuery?.matches ?? false;
    let fine = fineQuery?.matches ?? false;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let margin = 72;

    let stars: Star[] = [];
    let clouds: Cloud[] = [];
    let motes: Mote[] = [];
    let streaks: Streak[] = [];
    let ridges: RidgeLayer[] = [];

    let dark = html.classList.contains("dark");
    let palette = dark ? DARK_PALETTE : LIGHT_PALETTE;
    let glowOff = html.getAttribute("data-glow") === "off";

    // Pointer parallax targets (eased in the draw loop).
    let targetPx = 0;
    let targetPy = 0;
    let px = 0;
    let py = 0;
    let scrollY = 0;
    let nextStreakAt = 3.5;

    let raf = 0;
    let last = 0;
    let lastDraw = 0;
    let elapsed = 0;
    let started = false;

    function buildScene() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, width < 768 ? 1.25 : 1.5);
      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      const rand = seeded(1337);
      const small = width < 768;
      const starCount = small ? 38 : 86;
      stars = Array.from({ length: starCount }, () => ({
        x: rand(),
        y: 0.04 + rand() * 0.56,
        r: 0.4 + rand() * 1.15,
        depth: 0.3 + rand() * 0.7,
        phase: rand() * Math.PI * 2,
        speed: 0.35 + rand() * 1.1,
      }));

      const cloudCount = small ? 4 : 7;
      clouds = Array.from({ length: cloudCount }, (_, i) => ({
        x: rand(),
        y: 0.06 + rand() * 0.46,
        w: (small ? 340 : 460) * (0.6 + rand() * 0.9),
        h: (small ? 150 : 190) * (0.6 + rand() * 0.6),
        layer: (i % 2) as 0 | 1,
        speed: 0.0035 + rand() * 0.006,
        alpha: 0.55 + rand() * 0.45,
        phase: rand() * Math.PI * 2,
      }));

      const moteCount = small ? 14 : 26;
      motes = Array.from({ length: moteCount }, () => ({
        x: rand() * width,
        y: rand() * height,
        r: 0.7 + rand() * 1.6,
        vy: 5 + rand() * 12,
        drift: 4 + rand() * 10,
        phase: rand() * Math.PI * 2,
        alpha: 0.22 + rand() * 0.4,
        depth: 0.4 + rand() * 0.8,
      }));

      margin = 72;
      ridges = [0, 1, 2].map((layer) => {
        const built = buildRidgePath(width, height, margin, layer);
        return {
          path: built.path,
          baseRatio: built.baseRatio,
          amp: built.amp,
          parX: [7, 14, 24][layer]!,
          parY: [0.035, 0.075, 0.13][layer]!,
        };
      });
      streaks = [];
    }

    function draw(dt: number) {
      const w = width;
      const h = height;
      const t = elapsed;
      const c = ctx!;
      const p = palette;
      c.clearRect(0, 0, w, h);

      // --- Stars (tiny glowing dots with a slow twinkle + gentle parallax)
      for (const s of stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
        const sx = s.x * w - px * 4 * s.depth;
        const sy = s.y * h - py * 3 * s.depth - scrollY * 0.035 * s.depth;
        if (sy < -6 || sy > h * 0.74) continue;
        const a = p.starAlpha * twinkle * s.depth;
        if (s.r > 0.95) {
          const size = s.r * 9;
          c.globalAlpha = a * 0.75;
          c.drawImage(glowSprite(p.starRgb), sx - size / 2, sy - size / 2, size, size);
        }
        c.globalAlpha = a;
        c.fillStyle = `rgb(${p.starRgb})`;
        c.beginPath();
        c.arc(sx, sy, s.r * 0.72, 0, Math.PI * 2);
        c.fill();
      }

      // --- Energy ribbons (aurora-like light waves)
      c.save();
      c.globalCompositeOperation = "lighter";
      for (let layer = 0; layer < 2; layer++) {
        const baseY = h * (layer === 0 ? 0.3 : 0.44) - py * 8 - scrollY * 0.03;
        const top: number[] = [];
        const bottom: number[] = [];
        for (let x = -40; x <= w + 40; x += 32) {
          const y =
            baseY +
            Math.sin(x * 0.0026 + t * (layer === 0 ? 0.22 : -0.17) + layer * 1.9) * (26 + layer * 8) +
            Math.sin(x * 0.0061 - t * 0.13 + layer) * 12;
          const thickness = (layer === 0 ? 58 : 84) + Math.sin(x * 0.004 + t * 0.2) * 16;
          top.push(y);
          bottom.push(y + thickness);
        }
        c.beginPath();
        let first = true;
        let x0 = -40;
        for (let i = 0; i < top.length; i++, x0 += 32) {
          if (first) {
            c.moveTo(x0 - px * 10, top[i]!);
            first = false;
          } else c.lineTo(x0 - px * 10, top[i]!);
        }
        x0 = -40 + (top.length - 1) * 32;
        for (let i = bottom.length - 1; i >= 0; i--, x0 -= 32) {
          c.lineTo(x0 - px * 10, bottom[i]!);
        }
        c.closePath();
        const grad = c.createLinearGradient(0, 0, w, 0);
        const rgb = p.waveRgb[layer]!;
        grad.addColorStop(0, `rgba(${rgb},0)`);
        grad.addColorStop(0.3, `rgba(${rgb},${p.waveAlpha})`);
        grad.addColorStop(0.62, `rgba(${rgb},${p.waveAlpha * 0.85})`);
        grad.addColorStop(1, `rgba(${rgb},0)`);
        c.globalAlpha = 1;
        c.fillStyle = grad;
        c.fill();
      }
      c.restore();

      // --- Stars again? no — order: ribbons sit behind clouds. Clouds next.
      for (const cl of clouds) {
        const cx = ((cl.x + t * cl.speed) % 1.35) - 0.17;
        const x = cx * (w + cl.w) - cl.w / 2 - px * 18 * cl.layer;
        const y = cl.y * h + Math.sin(t * 0.06 + cl.phase) * 10 - py * 10 * cl.layer - scrollY * 0.05;
        c.globalAlpha = p.cloudAlpha[cl.layer] * cl.alpha;
        c.drawImage(cloudSprite(p.cloudRgb[cl.layer]!), x, y - cl.h / 2, cl.w, cl.h);
      }
      c.globalAlpha = 1;

      // --- Floating energy motes (ambient, independent of the interactive particles)
      c.save();
      c.globalCompositeOperation = "lighter";
      const moteSprite = glowSprite(p.moteRgb);
      for (const m of motes) {
        const my = (((m.y - t * m.vy) % (h + 40)) + h + 40) % (h + 40) - 20;
        const mx = m.x + Math.sin(t * 0.35 + m.phase) * m.drift - px * 13 * m.depth;
        const twinkle = 0.6 + 0.4 * Math.sin(t * 0.9 + m.phase);
        const size = m.r * 9;
        c.globalAlpha = m.alpha * twinkle * (p.dark ? 1 : 0.5);
        c.drawImage(moteSprite, mx - size / 2, my - size / 2, size, size);
      }
      c.restore();
      c.globalAlpha = 1;

      // --- Shooting light streaks (rare, subtle)
      if (!reduced && t > nextStreakAt && streaks.length < 2) {
        const fromLeft = Math.random() < 0.6;
        const startX = (fromLeft ? 0.1 + Math.random() * 0.45 : 0.45 + Math.random() * 0.45) * w;
        const startY = (0.08 + Math.random() * 0.22) * h;
        const dir = fromLeft ? 1 : -1;
        streaks.push({
          x: startX,
          y: startY,
          len: 150 + Math.random() * 140,
          vx: dir * (210 + Math.random() * 130),
          vy: 46 + Math.random() * 30,
          life: 0,
          max: 1.1 + Math.random() * 0.7,
        });
        nextStreakAt = t + 5.5 + Math.random() * 6;
      }
      for (let i = streaks.length - 1; i >= 0; i--) {
        const s = streaks[i]!;
        s.life += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.life >= s.max) {
          streaks.splice(i, 1);
          continue;
        }
        const fade = Math.sin((s.life / s.max) * Math.PI);
        const nx = s.vx / Math.hypot(s.vx, s.vy);
        const ny = s.vy / Math.hypot(s.vx, s.vy);
        const tailX = s.x - nx * s.len;
        const tailY = s.y - ny * s.len;
        const g = c.createLinearGradient(tailX, tailY, s.x, s.y);
        g.addColorStop(0, `rgba(${p.streakRgb},0)`);
        g.addColorStop(1, `rgba(${p.streakRgb},${0.55 * fade})`);
        c.strokeStyle = g;
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(tailX, tailY);
        c.lineTo(s.x, s.y);
        c.stroke();
        c.globalAlpha = 0.8 * fade;
        c.drawImage(glowSprite(p.streakRgb), s.x - 10, s.y - 10, 20, 20);
        c.globalAlpha = 1;
      }

      // --- Parallax mountain ridges (far → near)
      c.save();
      c.globalCompositeOperation = "source-over";
      for (let layer = 0; layer < ridges.length; layer++) {
        const r = ridges[layer]!;
        const style = p.ridges[layer]!;
        const offX = -margin + px * r.parX * -1;
        const offY = -scrollY * r.parY;
        c.save();
        c.translate(offX, offY);
        const grad = c.createLinearGradient(0, h * (r.baseRatio - r.amp), 0, h * r.baseRatio + 60);
        grad.addColorStop(0, style.top);
        grad.addColorStop(1, style.bottom);
        c.fillStyle = grad;
        c.fill(r.path);
        c.strokeStyle = style.rim;
        c.lineWidth = 1.15;
        strokeRidgeRim(c, w, h, margin, layer);
        c.restore();
      }
      c.restore();

      // Soft horizon glow where the ridges meet the sky
      c.save();
      c.globalCompositeOperation = "lighter";
      const horizon = c.createRadialGradient(
        w * 0.5 - px * 12,
        h * 0.74 - scrollY * 0.05,
        0,
        w * 0.5 - px * 12,
        h * 0.74 - scrollY * 0.05,
        Math.max(w, h) * 0.55,
      );
      horizon.addColorStop(0, `rgba(${p.waveRgb[0]},${p.dark ? 0.1 : 0.05})`);
      horizon.addColorStop(1, `rgba(${p.waveRgb[0]},0)`);
      c.fillStyle = horizon;
      c.fillRect(0, 0, w, h);
      c.restore();
    }

    function canAnimate() {
      return !reduced && !document.hidden && started;
    }

    let pendingDt = 0;

    function frame(now: number) {
      raf = 0;
      if (!canAnimate()) return;
      if (!last) last = now;
      const rawDt = Math.min((now - last) / 1000, 0.1);
      last = now;
      pendingDt += rawDt;
      // Throttle the ambient scene to ~30fps to stay light on CPUs.
      if (now - lastDraw < 30) {
        raf = requestAnimationFrame(frame);
        return;
      }
      lastDraw = now;
      const step = Math.min(pendingDt, 0.12);
      pendingDt = 0;
      elapsed += step;
      // Ease pointer parallax.
      px += (targetPx - px) * Math.min(1, step * 3.4);
      py += (targetPy - py) * Math.min(1, step * 3.4);
      draw(step);
      raf = requestAnimationFrame(frame);
    }

    function drawStill() {
      elapsed = 4;
      px = 0;
      py = 0;
      draw(0);
    }

    function start() {
      if (started) return;
      started = true;
      last = 0;
      if (reduced) {
        // Draw one calm static frame; no animation loop.
        drawStill();
        return;
      }
      if (!raf) raf = requestAnimationFrame(frame);
    }

    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      lastDraw = 0;
      pendingDt = 0;
    }

    function onMove(e: PointerEvent) {
      if (!fine || e.pointerType !== "mouse") return;
      targetPx = (e.clientX / window.innerWidth - 0.5) * 2;
      targetPy = (e.clientY / window.innerHeight - 0.5) * 2;
    }

    function onScroll() {
      scrollY = window.scrollY || 0;
    }

    let resizeTimer = 0;
    function onResize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        buildScene();
        scrollY = window.scrollY || 0;
        if (!raf && started && !reduced) raf = requestAnimationFrame(frame);
        else if (!canAnimate()) drawStill();
      }, 140);
    }

    function playVideo() {
      if (!video) return;
      video.muted = true;
      void video.play().catch(() => {});
    }

    function onVisibility() {
      if (document.hidden) {
        stop();
        video?.pause();
      } else if (started && !reduced && !glowOff) {
        last = 0;
        if (!raf) raf = requestAnimationFrame(frame);
        playVideo();
      }
    }

    function onAttrChange() {
      dark = html.classList.contains("dark");
      palette = dark ? DARK_PALETTE : LIGHT_PALETTE;
      const nextGlowOff = html.getAttribute("data-glow") === "off";
      if (glowOff !== nextGlowOff) {
        glowOff = nextGlowOff;
        if (glowOff) {
          stop();
          video?.pause();
        } else if (!document.hidden && !reduced) {
          last = 0;
          if (!raf) raf = requestAnimationFrame(frame);
          playVideo();
        }
      }
      if (!raf) drawStill();
    }

    function onReducedChange() {
      reduced = reducedQuery?.matches ?? false;
      if (reduced) {
        stop();
        video?.pause();
        drawStill();
      } else {
        nextStreakAt = elapsed + 3;
        last = 0;
        if (!glowOff && !document.hidden && !raf) raf = requestAnimationFrame(frame);
        if (!glowOff) playVideo();
      }
      root!.dataset["reduced"] = reduced ? "1" : "0";
    }

    function onFineChange() {
      fine = fineQuery?.matches ?? false;
      if (!fine) {
        targetPx = 0;
        targetPy = 0;
      }
    }

    buildScene();
    onScroll();
    root.dataset["reduced"] = reduced ? "1" : "0";

    // Start in view; video playback is best-effort and failure just leaves the canvas scene.
    if (reduced || glowOff || document.hidden) video?.pause();
    else playVideo();
    start();
    root.dataset["ready"] = "1";

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    reducedQuery?.addEventListener?.("change", onReducedChange);
    fineQuery?.addEventListener?.("change", onFineChange);

    const observer = new MutationObserver(onAttrChange);
    observer.observe(html, { attributes: true, attributeFilter: ["class", "data-glow", "data-accent"] });

    return () => {
      stop();
      window.clearTimeout(resizeTimer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      reducedQuery?.removeEventListener?.("change", onReducedChange);
      fineQuery?.removeEventListener?.("change", onFineChange);
      observer.disconnect();
      root.dataset["ready"] = "";
      root.dataset["reduced"] = "";
    };
  }, []);

  return (
    <div ref={rootRef} className="ambient-root" aria-hidden="true">
      <div className="ambient-video-wrap">
        <video
          ref={videoRef}
          className="ambient-video"
          poster="/media/destro-atmosphere-poster.jpg"
          muted
          loop
          playsInline
          preload="metadata"
          tabIndex={-1}
          disablePictureInPicture
        >
          <source src="/media/destro-atmosphere.webm" type="video/webm" />
          <source src="/media/destro-atmosphere.mp4" type="video/mp4" />
        </video>
      </div>
      <canvas ref={canvasRef} className="ambient-canvas" />
      <div className="ambient-grid" />
      <div className="ambient-blob ambient-blob-a" />
      <div className="ambient-blob ambient-blob-b" />
      <div className="ambient-blob ambient-blob-c" />
      <div className="ambient-cursor" />
    </div>
  );
}

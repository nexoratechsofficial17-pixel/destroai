import { useCallback, useEffect, useRef, useState } from "react";
import { DestroMark } from "@/components/destro-logo";

/**
 * Destro Portal — the opening sequence for a first visit in a session.
 *
 *  1. Screen starts almost black with drifting dust.
 *  2. A cloud of blue energy particles swirls in and assembles into the Destro "D".
 *  3. The mark ignites, then a blue energy wave sweeps across the screen.
 *  4. The portal dissolves, revealing the living mountain homepage.
 *
 * Click, tap, Escape/Enter/Space or the Skip button ends it immediately.
 * Skipped for `prefers-reduced-motion`. Lasts ~2.5 seconds including the fade.
 */

type PortalParticle = {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  cx: number;
  cy: number;
  delay: number;
  dur: number;
  r: number;
  tone: 0 | 1 | 2;
  phase: number;
};

const PORTAL_COLORS = ["69,182,255", "22,119,255", "226,244,255"] as const;
const portalSprites = new Map<string, HTMLCanvasElement>();

function portalSprite(rgb: string): HTMLCanvasElement {
  const hit = portalSprites.get(rgb);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.25, `rgba(${rgb},0.8)`);
  grad.addColorStop(0.55, `rgba(${rgb},0.2)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  portalSprites.set(rgb, c);
  return c;
}

function fallbackTargets(): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    const radius = i % 4 === 0 ? 26 + Math.random() * 48 : 62 + Math.random() * 10;
    pts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  return pts;
}

export function DestroPortal({ onDone }: { onDone: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const [phase, setPhase] = useState<"assemble" | "logo" | "wave">("assemble");
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
    setLeaving(true);
    // Let the portal fade into the living homepage before unmounting.
    timersRef.current.push(
      window.setTimeout(() => {
        onDoneRef.current();
      }, 420),
    );
  }, []);

  // Phase timeline + skip controls + scroll lock while the portal is open.
  useEffect(() => {
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = "hidden";
    timersRef.current.push(
      window.setTimeout(() => setPhase("logo"), 1060),
      window.setTimeout(() => setPhase("wave"), 1380),
      window.setTimeout(() => finish(), 2120),
    );

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener("keydown", onKey);
    const root = rootRef.current;
    root?.addEventListener("pointerdown", finish);
    // Move focus to the skip control so keyboard users can leave immediately.
    const focusTimer = window.setTimeout(() => skipRef.current?.focus({ preventScroll: true }), 60);
    return () => {
      window.clearTimeout(focusTimer);
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
      html.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      root?.removeEventListener("pointerdown", finish);
    };
  }, [finish]);

  // Particle assembly canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = w / 2;
    const cy = h / 2;
    const markSize = w < 480 ? 136 : 172;
    const count = w < 480 ? 86 : 128;

    const dust = Array.from({ length: w < 480 ? 36 : 64 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.4 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 1.2,
    }));

    let targets = fallbackTargets();
    let particles: PortalParticle[] = [];

    function buildParticles() {
      particles = Array.from({ length: count }, (_, i) => {
        const target = targets[i % targets.length]!;
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.max(w, h) * (0.42 + Math.random() * 0.35);
        const sx = cx + Math.cos(angle) * dist;
        const sy = cy + Math.sin(angle) * dist * 0.8;
        const tx = cx + target.x;
        const ty = cy + target.y;
        // Control point bends each particle's path into a gentle swirl around the mark.
        const bend = (Math.random() - 0.5) * 340 + (i % 2 === 0 ? 90 : -90);
        const mx = (sx + tx) / 2;
        const my = (sy + ty) / 2;
        const dx = tx - sx;
        const dy = ty - sy;
        const len = Math.hypot(dx, dy) || 1;
        return {
          sx,
          sy,
          tx,
          ty,
          cx: mx + (-dy / len) * bend,
          cy: my + (dx / len) * bend,
          delay: Math.random() * 0.22,
          dur: 0.62 + Math.random() * 0.3,
          r: 1 + Math.random() * 2.1,
          tone: (Math.random() < 0.5 ? 0 : Math.random() < 0.72 ? 1 : 2) as 0 | 1 | 2,
          phase: Math.random() * Math.PI * 2,
        };
      });
    }

    buildParticles();

    // Sample the real Destro mark from the favicon to get particle targets.
    let disposed = false;
    const img = new Image();
    img.onload = () => {
      if (disposed) return;
      try {
        const off = document.createElement("canvas");
        off.width = markSize;
        off.height = markSize;
        const octx = off.getContext("2d");
        if (!octx) return;
        octx.drawImage(img, 0, 0, markSize, markSize);
        const data = octx.getImageData(0, 0, markSize, markSize).data;
        const bright: { x: number; y: number }[] = [];
        const step = markSize > 150 ? 3 : 2;
        for (let y = 0; y < markSize; y += step) {
          for (let x = 0; x < markSize; x += step) {
            const idx = (y * markSize + x) * 4;
            const a = data[idx + 3] ?? 0;
            const sum = (data[idx] ?? 0) + (data[idx + 1] ?? 0) + (data[idx + 2] ?? 0);
            // Keep the glowing shell, ring, mountain highlights and star — skip the dark tile.
            if (a > 120 && sum > 300) {
              bright.push({ x: x - markSize / 2, y: y - markSize / 2 });
            }
          }
        }
        if (bright.length > 40) {
          // Deterministic shuffle, then take a representative slice.
          for (let i = bright.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [bright[i], bright[j]] = [bright[j]!, bright[i]!];
          }
          targets = bright.slice(0, count);
          const existing = particles;
          buildParticles();
          // Keep already-sampled start positions and timings so swapping targets causes no jump.
          particles = particles.map((p, i) => ({
            ...p,
            sx: existing[i]?.sx ?? p.sx,
            sy: existing[i]?.sy ?? p.sy,
            delay: existing[i]?.delay ?? p.delay,
            dur: existing[i]?.dur ?? p.dur,
          }));
        }
      } catch {
        // Fallback ring targets already in use.
      }
    };
    img.src = "/favicon.svg";

    const start = performance.now();
    let raf = 0;

    function draw(now: number) {
      if (disposed) return;
      const t = (now - start) / 1000;
      ctx!.clearRect(0, 0, w, h);

      // Background dust.
      ctx!.globalCompositeOperation = "lighter";
      const dustSprite = portalSprite("120,190,255");
      for (const d of dust) {
        const twinkle = 0.35 + 0.4 * Math.sin(t * d.speed * 2 + d.phase);
        const drift = Math.sin(t * 0.5 + d.phase) * 6;
        const size = d.r * 7;
        ctx!.globalAlpha = Math.max(0, twinkle * 0.5);
        ctx!.drawImage(dustSprite, d.x + drift - size / 2, d.y - size / 2, size, size);
      }

      // Converging particles.
      const fadeOut = t > 1.08 ? Math.max(0, 1 - (t - 1.08) / 0.42) : 1;
      for (const p of particles) {
        const k = Math.max(0, Math.min(1, (t - p.delay) / p.dur));
        if (k <= 0) continue;
        const e = 1 - Math.pow(1 - k, 3);
        const inv = 1 - e;
        // Quadratic Bézier from start → control → target.
        const x = inv * inv * p.sx + 2 * inv * e * p.cx + e * e * p.tx;
        const y = inv * inv * p.sy + 2 * inv * e * p.cy + e * e * p.ty;
        const pulse = k >= 1 ? 0.72 + 0.28 * Math.sin(t * 6 + p.phase) : 0.82;
        const alpha = Math.min(1, 0.25 + e * 0.8) * pulse * fadeOut;
        if (alpha <= 0.01) continue;
        const size = p.r * (7 + e * 6) * (k >= 1 ? 1.15 : 1.35);
        ctx!.globalAlpha = alpha;
        ctx!.drawImage(portalSprite(PORTAL_COLORS[p.tone]), x - size / 2, y - size / 2, size, size);
      }

      // Bright core that gathers at the mark.
      const core = Math.max(0, Math.min(1, t / 1.05));
      const coreAlpha = Math.sin(core * Math.PI * 0.5) * (t > 1.1 ? Math.max(0, 1 - (t - 1.1) / 0.35) : 1);
      if (coreAlpha > 0.01) {
        const coreSize = markSize * (1.5 + core * 1.4);
        ctx!.globalAlpha = coreAlpha * 0.38;
        ctx!.drawImage(
          portalSprite("22,119,255"),
          cx - coreSize / 2,
          cy - coreSize / 2,
          coreSize,
          coreSize,
        );
        ctx!.globalAlpha = coreAlpha * 0.35;
        ctx!.drawImage(
          portalSprite("69,182,255"),
          cx - coreSize / 3,
          cy - coreSize / 3,
          coreSize / 1.5,
          coreSize / 1.5,
        );
      }
      ctx!.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    }

    raf = requestAnimationFrame(draw);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={`portal-root${leaving ? " portal-leaving" : ""}`}
      data-phase={phase}
      data-leaving={leaving ? "1" : "0"}
      role="dialog"
      aria-label="Destro AI intro animation"
      aria-modal="true"
    >
      <canvas ref={canvasRef} className="portal-canvas" aria-hidden="true" />
      <div className="portal-logo-stage" aria-hidden="true">
        <span className="portal-aura" />
        <span className="portal-ring portal-ring-a" />
        <span className="portal-ring portal-ring-b" />
        <DestroMark className="portal-mark" />
        <span className="portal-wordmark">DESTRO AI</span>
      </div>
      <span className="portal-orbit" aria-hidden="true" />
      <div className="portal-wave" aria-hidden="true" />
      <button ref={skipRef} type="button" className="portal-skip" onClick={finish}>
        Skip intro
      </button>
    </div>
  );
}

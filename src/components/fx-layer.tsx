import { useEffect, useRef } from "react";

/**
 * Interactive FX layer.
 *
 *  - Reactive particle field: particles drift, gently move away from the cursor,
 *    link into a subtle constellation near it, and a soft blue energy trail follows.
 *  - Click bursts: glowing sparks + expanding energy rings.
 *  - Custom desktop cursor: one hollow ring with the dot locked dead-center inside
 *    it, both sharing the exact pointer position (no lag, no offset). Hovering
 *    buttons/links/cards only changes the ring's color or corner shape — never its
 *    size — so it cannot bulge or look like a second cursor. Click/hold feedback
 *    compresses the ring concentrically around the dot.
 *    Hidden on touch devices; native caret returns over text inputs so typing and
 *    text selection keep working normally.
 *  - Button ripple + spark effect through event delegation (works for every button,
 *    link styled as a button, and anything marked data-fx-button).
 *
 * Everything is disabled under `prefers-reduced-motion` and pauses when the tab
 * is hidden. The overlay never captures pointer events.
 */

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
  depth: number;
  homeX: number;
  homeY: number;
};

type Trail = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
  tone: 0 | 1;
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
  gravity: number;
};

type Ring = {
  x: number;
  y: number;
  life: number;
  max: number;
  from: number;
  to: number;
  width: number;
  alpha: number;
  delay: number;
};

const CYAN = "69,182,255";
const BLUE = "22,119,255";
const ICE = "214,240,255";

const SPRITES = new Map<string, HTMLCanvasElement>();

function sprite(rgb: string): HTMLCanvasElement {
  const cached = SPRITES.get(rgb);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.22, `rgba(${rgb},0.8)`);
  grad.addColorStop(0.5, `rgba(${rgb},0.22)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  SPRITES.set(rgb, c);
  return c;
}

function makeParticles(count: number, w: number, h: number): Particle[] {
  const list: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    list.push({
      x,
      y,
      homeX: x,
      homeY: y,
      vx: (Math.random() - 0.5) * 7,
      vy: -3 - Math.random() * 9,
      r: 0.8 + Math.random() * 1.7,
      alpha: 0.28 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
      depth: 0.35 + Math.random() * 0.65,
    });
  }
  return list;
}

function interactiveTarget(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  return target.closest(
    "button, [role='button'], input[type='submit'], input[type='button'], .btn-gradient, [data-fx-button], .lovable-auth-button, [data-fx-card]",
  );
}

function spawnRipple(el: Element, clientX: number, clientY: number) {
  if (!(el instanceof HTMLElement)) return;
  if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") return;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  el.classList.add("fx-ripple-host");
  const span = document.createElement("span");
  span.className = "fx-ripple";
  const size = Math.max(rect.width, rect.height) * 2.1;
  span.style.width = `${size}px`;
  span.style.height = `${size}px`;
  span.style.left = `${clientX - rect.left}px`;
  span.style.top = `${clientY - rect.top}px`;
  el.appendChild(span);
  const remove = () => span.remove();
  span.addEventListener("animationend", remove, { once: true });
  window.setTimeout(remove, 900);
}

export function FxLayer() {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  // --- Button ripples (mouse, touch and pen; skipped for reduced motion) ---
  useEffect(() => {
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const target = interactiveTarget(e.target);
      if (!target) return;
      spawnRipple(target, e.clientX, e.clientY);
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  // --- Particle field + custom cursor ---
  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const dot = dotRef.current;
    const ring = ringRef.current;
    if (!root || !canvas || !dot || !ring) return;
    if (typeof window.matchMedia !== "function") return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const html = document.documentElement;
    html.classList.add("fx-cursor-on");
    root.dataset["active"] = "1";

    let dark = html.classList.contains("dark");
    let width = 0;
    let height = 0;
    let dpr = 1;
    let prevWidth = 0;
    let prevHeight = 0;

    let particles: Particle[] = [];
    const trails: Trail[] = [];
    const sparks: Spark[] = [];
    const rings: Ring[] = [];

    const pointer = {
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      targetX: window.innerWidth / 2,
      targetY: window.innerHeight / 2,
      velocityX: 0,
      velocityY: 0,
      lastX: window.innerWidth / 2,
      lastY: window.innerHeight / 2,
      active: false,
      emotion: 0,
    };
    let dotX = pointer.x;
    let dotY = pointer.y;
    let trailDistance = 0;
    let magnetEl: HTMLElement | null = null;
    let hoverState = "default";
    let raf = 0;
    let last = 0;
    let reducedNow = false;

    function setupCanvas() {
      prevWidth = width || window.innerWidth;
      prevHeight = height || window.innerHeight;
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, width < 768 ? 1.25 : 1.75);
      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      const desired = width < 700 ? 34 : width < 1100 ? 52 : 68;
      if (particles.length === 0) {
        particles = makeParticles(desired, width, height);
      } else {
        // Scale existing particle positions to the new viewport.
        const sx = width / Math.max(1, prevWidth);
        const sy = height / Math.max(1, prevHeight);
        for (const p of particles) {
          p.x *= sx;
          p.y *= sy;
          p.homeX = p.x;
          p.homeY = p.y;
        }
      }
    }

    function setHover(next: string) {
      if (hoverState === next) return;
      hoverState = next;
      dot!.dataset["state"] = next;
      ring!.dataset["state"] = next;
      root!.dataset["state"] = next;
    }

    function resetMagnet() {
      if (magnetEl) {
        magnetEl.style.setProperty("--magnet-x", "0px");
        magnetEl.style.setProperty("--magnet-y", "0px");
        magnetEl = null;
      }
    }

    function updateTarget(el: Element | null) {
      if (!el) {
        setHover("default");
        resetMagnet();
        return;
      }
      const text = el.closest(
        "input:not([type='button']):not([type='submit']):not([type='checkbox']):not([type='radio']):not([type='range']):not([type='file']), textarea, [contenteditable='true']",
      );
      if (text) {
        resetMagnet();
        setHover("text");
        return;
      }
      if (
        el.closest(
          "button, [role='button'], input[type='submit'], input[type='button'], input[type='checkbox'], input[type='radio'], select, .btn-gradient, [data-fx-button], .lovable-auth-button",
        )
      ) {
        resetMagnet();
        setHover("button");
        return;
      }
      if (el.closest("a[href], summary")) {
        resetMagnet();
        setHover("link");
        return;
      }
      const card = el.closest<HTMLElement>("[data-magnetic], .hover-lift, .glass-card");
      if (card) {
        if (magnetEl !== card) {
          resetMagnet();
          if (card.hasAttribute("data-magnetic")) magnetEl = card;
        }
        setHover("card");
        return;
      }
      resetMagnet();
      setHover("default");
    }

    function onPointerMove(e: PointerEvent) {
      if (e.pointerType !== "mouse") return;
      const x = e.clientX;
      const y = e.clientY;
      if (!pointer.active) {
        pointer.active = true;
        dotX = x;
        dotY = y;
        pointer.lastX = x;
        pointer.lastY = y;
        root!.dataset["visible"] = "1";
      }
      pointer.targetX = x;
      pointer.targetY = y;

      const dx = x - pointer.lastX;
      const dy = y - pointer.lastY;
      const dist = Math.hypot(dx, dy);
      pointer.lastX = x;
      pointer.lastY = y;

      if (dist > 0.5) {
        trailDistance += dist;
        // Emit faint energy sparks just *behind* the travel path (never on top of
        // the pointer) so no glowing blob can build up under the ring.
        if (trailDistance > 11 && trails.length < 90) {
          trailDistance = 0;
          const ux = dx / dist;
          const uy = dy / dist;
          const back = 13 + Math.random() * 9;
          const side = (Math.random() - 0.5) * 10;
          trails.push({
            x: x - ux * back - uy * side,
            y: y - uy * back + ux * side,
            vx: -ux * 26 + (Math.random() - 0.5) * 16,
            vy: -uy * 26 + (Math.random() - 0.5) * 16,
            life: 0,
            max: 0.34 + Math.random() * 0.3,
            r: 0.8 + Math.random() * 1.2,
            tone: Math.random() < 0.6 ? 0 : 1,
          });
        }
        pointer.velocityX = pointer.velocityX * 0.7 + dx * 0.3;
        pointer.velocityY = pointer.velocityY * 0.7 + dy * 0.3;
      }

      updateTarget(e.target instanceof Element ? e.target : null);

      // Soft magnetic attraction for cards: nudge them toward the cursor.
      if (magnetEl) {
        const rect = magnetEl.getBoundingClientRect();
        const ox = (x - (rect.left + rect.width / 2)) * 0.1;
        const oy = (y - (rect.top + rect.height / 2)) * 0.1;
        magnetEl.style.setProperty("--magnet-x", `${Math.max(-9, Math.min(9, ox)).toFixed(2)}px`);
        magnetEl.style.setProperty("--magnet-y", `${Math.max(-9, Math.min(9, oy)).toFixed(2)}px`);
      }
    }

    function explode(x: number, y: number, strong: boolean) {
      const count = strong ? 30 : 20;
      rings.push({
        x,
        y,
        life: 0,
        max: 0.55,
        from: 6,
        to: strong ? 96 : 78,
        width: 2,
        alpha: strong ? 0.7 : 0.5,
        delay: 0,
      });
      rings.push({
        x,
        y,
        life: 0,
        max: 0.8,
        from: 2,
        to: strong ? 132 : 104,
        width: 1.2,
        alpha: 0.32,
        delay: 0.06,
      });
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (strong ? 90 : 60) + Math.random() * (strong ? 330 : 240);
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          max: 0.45 + Math.random() * 0.55,
          r: 0.9 + Math.random() * 2,
          tone: Math.random() < 0.55 ? 0 : Math.random() < 0.6 ? 2 : 1,
          drag: 2.6 + Math.random() * 2.2,
          gravity: 24 + Math.random() * 40,
        });
      }
      if (sparks.length > 260) sparks.splice(0, sparks.length - 260);
      if (rings.length > 18) rings.splice(0, rings.length - 18);
    }

    function onPointerDown(e: PointerEvent) {
      if (e.pointerType !== "mouse") return;
      if (!pointer.active) onPointerMove(e);
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.emotion = 1;
      root!.dataset["pressed"] = "1";
      const target = e.target instanceof Element ? e.target : null;
      const onControl = Boolean(
        target?.closest(
          "button, a[href], [role='button'], [data-fx-button], [data-magnetic], .btn-gradient, .glass-card, input, select, textarea",
        ),
      );
      explode(e.clientX, e.clientY, onControl);
    }

    function onPointerUp() {
      pointer.emotion = 0;
      root!.dataset["pressed"] = "0";
    }

    function onLeaveWindow() {
      pointer.active = false;
      root!.dataset["visible"] = "0";
      pointer.emotion = 0;
      root!.dataset["pressed"] = "0";
      resetMagnet();
      setHover("default");
    }

    function onWindowBlur() {
      onPointerUp();
      onLeaveWindow();
    }

    function onVisibility() {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else if (!raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    }

    let resizeTimer = 0;
    function onResize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        setupCanvas();
      }, 140);
    }

    function tick(now: number) {
      raf = 0;
      if (document.hidden || reducedNow) return;
      if (!last) last = now;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const t = now / 1000;

      // Ring + dot share the exact same transform, so the dot always sits dead
      // center inside the circle (no lag, no offset) and aiming stays precise.
      // Hover/press feedback only animates their scale via CSS.
      pointer.x = pointer.targetX;
      pointer.y = pointer.targetY;
      dotX = pointer.x;
      dotY = pointer.y;
      const cursorTransform = `translate3d(${dotX.toFixed(2)}px, ${dotY.toFixed(2)}px, 0)`;
      dot!.style.transform = cursorTransform;
      ring!.style.transform = cursorTransform;

      const c = ctx!;
      c.clearRect(0, 0, width, height);
      c.globalCompositeOperation = dark ? "lighter" : "source-over";
      const lum = dark ? 1 : 0.82;
      const cyanSprite = sprite(CYAN);
      const blueSprite = sprite(BLUE);
      const iceSprite = sprite(ICE);
      const sizeMul = dark ? 1 : 0.9;

      // Energy trail particles.
      for (let i = trails.length - 1; i >= 0; i--) {
        const p = trails[i]!;
        p.life += dt;
        if (p.life >= p.max) {
          trails.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - dt * 2.2;
        p.vy *= 1 - dt * 2.2;
        const k = p.life / p.max;
        const alpha = (1 - k) * (1 - k) * 0.3 * lum;
        const size = p.r * 5 * (1 - k * 0.4) * sizeMul;
        c.globalAlpha = alpha;
        c.drawImage(p.tone === 0 ? cyanSprite : blueSprite, p.x - size / 2, p.y - size / 2, size, size);
      }
      c.globalAlpha = 1;

      // Drifting particles + cursor interaction.
      const influence = 168;
      const near: Particle[] = [];
      for (const p of particles) {
        // Gentle float + wrap.
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.homeX += p.vx * dt;
        p.homeY += p.vy * dt;

        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < influence && d > 0.001) {
            const force = (1 - d / influence) * 260;
            p.x += (dx / d) * force * dt;
            p.y += (dy / d) * force * dt;
            p.homeX += (dx / d) * force * dt;
            p.homeY += (dy / d) * force * dt;
          }
        }

        // Wrap both position and home position.
        const pad = 24;
        if (p.x < -pad) p.x = p.homeX = width + pad;
        if (p.x > width + pad) p.x = p.homeX = -pad;
        if (p.y < -pad) p.y = p.homeY = height + pad;
        if (p.y > height + pad) p.y = p.homeY = -pad;
        if (p.homeX < -pad) p.homeX = width + pad;
        if (p.homeX > width + pad) p.homeX = -pad;
        if (p.homeY < -pad) p.homeY = height + pad;
        if (p.homeY > height + pad) p.homeY = -pad;

        let dist = 9999;
        if (pointer.active) {
          dist = Math.hypot(p.x - pointer.x, p.y - pointer.y);
          if (dist < influence) near.push(p);
        }
        const twinkle = 0.65 + 0.35 * Math.sin(t * (0.8 + p.depth) + p.phase);
        const boost = dist < influence ? 1 + (1 - dist / influence) * 0.9 : 1;
        const alpha = Math.min(1, p.alpha * twinkle * boost * lum);
        const size = p.r * 7.5 * sizeMul * (dist < influence ? 1.15 : 1);
        c.globalAlpha = alpha;
        c.drawImage(p.depth > 0.66 ? iceSprite : cyanSprite, p.x - size / 2, p.y - size / 2, size, size);
      }
      c.globalAlpha = 1;

      // Constellation lines near the cursor.
      if (near.length > 0) {
        c.lineWidth = 0.8;
        for (let i = 0; i < near.length; i++) {
          const a = near[i]!;
          for (let j = i + 1; j < near.length; j++) {
            const b = near[j]!;
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d < 104) {
              const alpha = (1 - d / 104) * 0.22 * lum;
              c.strokeStyle = `rgba(${CYAN},${alpha.toFixed(3)})`;
              c.beginPath();
              c.moveTo(a.x, a.y);
              c.lineTo(b.x, b.y);
              c.stroke();
            }
          }
          // Link to the cursor with a soft blue gradient line.
          const dx = a.x - pointer.x;
          const dy = a.y - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < 150) {
            const alpha = (1 - d / 150) * 0.2 * lum;
            c.strokeStyle = `rgba(${BLUE},${alpha.toFixed(3)})`;
            c.beginPath();
            c.moveTo(pointer.x, pointer.y);
            c.lineTo(a.x, a.y);
            c.stroke();
          }
        }
      }

      // Click sparks.
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]!;
        s.life += dt;
        if (s.life >= s.max) {
          sparks.splice(i, 1);
          continue;
        }
        s.vx *= 1 - Math.min(1, s.drag * dt);
        s.vy = s.vy * (1 - Math.min(1, s.drag * dt)) + s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const k = s.life / s.max;
        const fade = 1 - k;
        const alpha = fade * fade * 0.95 * lum;
        const spr = s.tone === 0 ? cyanSprite : s.tone === 1 ? blueSprite : iceSprite;
        // Short bright streak behind each spark.
        const trailX = s.x - s.vx * 0.022;
        const trailY = s.y - s.vy * 0.022;
        c.strokeStyle = `rgba(${s.tone === 2 ? ICE : CYAN},${(alpha * 0.55).toFixed(3)})`;
        c.lineWidth = Math.max(0.6, s.r * 0.7);
        c.beginPath();
        c.moveTo(trailX, trailY);
        c.lineTo(s.x, s.y);
        c.stroke();
        const size = s.r * (7 + fade * 9) * sizeMul;
        c.globalAlpha = alpha;
        c.drawImage(spr, s.x - size / 2, s.y - size / 2, size, size);
      }
      c.globalAlpha = 1;

      // Expanding energy rings.
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]!;
        r.life += dt;
        if (r.life >= r.max + r.delay) {
          rings.splice(i, 1);
          continue;
        }
        if (r.life < r.delay) continue;
        const k = Math.min(1, (r.life - r.delay) / r.max);
        const ease = 1 - Math.pow(1 - k, 3);
        const radius = r.from + (r.to - r.from) * ease;
        const alpha = (1 - k) * (1 - k) * r.alpha * lum;
        c.strokeStyle = `rgba(${CYAN},${alpha.toFixed(3)})`;
        c.lineWidth = Math.max(0.4, r.width * (1 - k * 0.7));
        c.beginPath();
        c.arc(r.x, r.y, radius, 0, Math.PI * 2);
        c.stroke();
        // Inner blue glow ring.
        c.strokeStyle = `rgba(${BLUE},${(alpha * 0.6).toFixed(3)})`;
        c.lineWidth = Math.max(0.5, r.width * 2.2 * (1 - k));
        c.beginPath();
        c.arc(r.x, r.y, radius * 0.92, 0, Math.PI * 2);
        c.stroke();
      }

      raf = requestAnimationFrame(tick);
    }

    function onReducedChange(e: MediaQueryListEvent) {
      reducedNow = e.matches;
      if (reducedNow) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        onLeaveWindow();
        html.classList.remove("fx-cursor-on");
        root!.dataset["active"] = "0";
      } else {
        html.classList.add("fx-cursor-on");
        root!.dataset["active"] = "1";
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    }

    setupCanvas();
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedQuery.addEventListener?.("change", onReducedChange);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("pointercancel", onPointerUp, { passive: true });
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    document.documentElement.addEventListener("mouseleave", onLeaveWindow);

    const observer = new MutationObserver(() => {
      dark = html.classList.contains("dark");
    });
    observer.observe(html, { attributes: true, attributeFilter: ["class"] });

    last = 0;
    raf = requestAnimationFrame(tick);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      reducedQuery.removeEventListener?.("change", onReducedChange);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      document.documentElement.removeEventListener("mouseleave", onLeaveWindow);
      observer.disconnect();
      resetMagnet();
      html.classList.remove("fx-cursor-on");
      root!.dataset["active"] = "0";
      root!.dataset["visible"] = "0";
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="fx-canvas" aria-hidden="true" />
      <div
        ref={rootRef}
        className="fx-cursor-root"
        data-active="0"
        data-visible="0"
        data-pressed="0"
        data-state="default"
        aria-hidden="true"
      >
        <div ref={ringRef} className="fx-cursor-ring" data-state="default" />
        <div ref={dotRef} className="fx-cursor-dot" data-state="default" />
      </div>
    </>
  );
}

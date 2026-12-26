import type { CSSProperties } from "react";

/** Tiny neural loading ring — used inside busy buttons and inline loaders. */
export function NeuralSpinner({
  size = 16,
  width = 2,
  className = "",
}: {
  size?: number;
  width?: number;
  className?: string;
}) {
  return (
    <span
      className={`neural-spinner ${className}`}
      style={{ "--spinner-size": `${size}px`, "--spinner-width": `${width}px` } as CSSProperties}
      aria-hidden="true"
    />
  );
}

/**
 * "Destro Energy Orb" — a glowing blue energy sphere with rotating orbital
 * rings and a pulsating halo. Pure CSS transforms/opacity; pauses for reduced motion.
 */
export function EnergyOrb({ size = 56, className = "" }: { size?: number; className?: string }) {
  return (
    <div
      className={`orb ${className}`}
      style={{ "--orb-size": `${size}px` } as CSSProperties}
      aria-hidden="true"
    >
      <span className="orb-halo" />
      <span className="orb-ring orb-ring-c" />
      <span className="orb-ring orb-ring-b" />
      <span className="orb-core" />
      <span className="orb-ring orb-ring-a" />
    </div>
  );
}

/**
 * Destro AI thinking animation: the energy orb paired with a label and three
 * typing dots. Shown while waiting for the first streamed token.
 */
export function ThinkingOrb({
  label = "Destro is thinking",
  size = 56,
  className = "",
}: {
  label?: string;
  size?: number;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-3.5 ${className}`} role="status" aria-live="polite">
      <EnergyOrb size={size} />
      <div className="flex flex-col gap-1.5">
        <span className="text-gradient-accent text-sm font-semibold tracking-tight">{label}</span>
        <span className="flex items-center gap-1.5" aria-hidden="true">
          <span className="typing-dot" />
          <span className="typing-dot" />
          <span className="typing-dot" />
          <span className="ml-1 text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Working
          </span>
        </span>
      </div>
    </div>
  );
}

/** Three blue bouncing dots — inline typing indicator. */
export function TypingDots({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 ${className}`}
      role="status"
      aria-label="Destro is thinking"
    >
      <span className="typing-dot" />
      <span className="typing-dot" />
      <span className="typing-dot" />
    </span>
  );
}

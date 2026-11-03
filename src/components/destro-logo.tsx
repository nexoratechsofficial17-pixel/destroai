export function DestroMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--primary)" />
          <stop offset="1" stopColor="var(--primary-glow)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#dg)" />
      <path d="M10 8h6.5a8 8 0 0 1 0 16H10z" fill="none" stroke="var(--primary-foreground)" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M14 16h7" stroke="var(--primary-foreground)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function DestroWordmark() {
  return (
    <span className="flex items-center gap-2">
      <DestroMark className="h-7 w-7" />
      <span className="font-display text-lg font-semibold">Destro AI</span>
    </span>
  );
}

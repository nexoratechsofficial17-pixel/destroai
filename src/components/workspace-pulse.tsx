import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, MessageSquareText, Pin } from "lucide-react";
import { conversationsQuery } from "@/lib/queries";
import { Skeleton } from "@/components/ui/skeleton";

type DayBucket = { key: string; label: string; fullLabel: string; count: number };

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Eases a number from its previous value to `target` with requestAnimationFrame. */
function useCountUp(target: number, duration = 850): number {
  const [value, setValue] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    if (prefersReducedMotion() || duration <= 0) {
      currentRef.current = target;
      setValue(target);
      return;
    }
    const from = currentRef.current;
    if (from === target) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (target - from) * eased);
      currentRef.current = next;
      setValue(next);
      if (t < 1) raf = requestAnimationFrame(tick);
      else currentRef.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
}

/** Real workspace metrics derived from the signed-in user's conversations. */
export function useWorkspacePulse() {
  const { data, isLoading, error } = useQuery(conversationsQuery);

  return useMemo(() => {
    const list = data ?? [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets: DayBucket[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      buckets.push({
        key: localDayKey(d),
        label: d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2),
        fullLabel: d.toLocaleDateString(undefined, {
          weekday: "long",
          month: "short",
          day: "numeric",
        }),
        count: 0,
      });
    }
    const byKey = new Map(buckets.map((b) => [b.key, b]));
    let weekTotal = 0;
    for (const c of list) {
      const when = new Date(c.updated_at);
      if (Number.isNaN(when.getTime())) continue;
      const bucket = byKey.get(localDayKey(when));
      if (!bucket) continue;
      bucket.count += 1;
      weekTotal += 1;
    }
    return {
      isLoading,
      error,
      total: list.length,
      pinned: list.filter((c) => c.pinned).length,
      activeDays: buckets.filter((b) => b.count > 0).length,
      weekTotal,
      buckets,
    };
  }, [data, isLoading, error]);
}

function StatTile({
  icon: Icon,
  label,
  value,
  hint,
  delay,
}: {
  icon: typeof MessageSquareText;
  label: string;
  value: number;
  hint: string;
  delay: number;
}) {
  const display = useCountUp(value);
  return (
    <div
      className="animate-fade-up group rounded-xl border border-border/80 bg-surface/55 p-3.5 transition-[border-color,box-shadow,transform,background-color] duration-300 hover:-translate-y-0.5 hover:border-primary/45 hover:bg-surface/80 hover:shadow-[0_12px_28px_-18px_rgb(var(--primary-rgb)/0.55)]"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center gap-2 text-muted-foreground">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary-glow transition-transform duration-300 group-hover:scale-110">
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em]">{label}</span>
      </div>
      <div className="font-display mt-2.5 text-2xl font-semibold leading-none tabular-nums text-foreground">
        {display.toLocaleString()}
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{hint}</p>
    </div>
  );
}

/**
 * "Workspace pulse" — a compact, real dashboard for the new-chat screen.
 * Counters and the 7-day activity chart are computed from the user's own
 * conversations (no placeholder numbers).
 */
export function WorkspacePulse() {
  const pulse = useWorkspacePulse();

  if (pulse.isLoading) {
    return (
      <div
        className="glass-card w-full max-w-2xl rounded-2xl p-4"
        aria-busy="true"
        aria-label="Loading workspace stats"
      >
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-5 w-14 rounded-full" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          <Skeleton className="h-[92px] rounded-xl" />
          <Skeleton className="h-[92px] rounded-xl" />
          <Skeleton className="h-[92px] rounded-xl" />
        </div>
      </div>
    );
  }

  if (pulse.error) return null;

  const max = Math.max(1, ...pulse.buckets.map((b) => b.count));
  const hasActivity = pulse.total > 0;
  // A fresh key re-triggers the bar growth animation whenever the chart data changes.
  const chartKey = `${pulse.weekTotal}-${pulse.buckets.map((b) => b.count).join("-")}`;

  return (
    <section
      aria-label="Workspace pulse"
      className="glass-card glow-border animate-fade-up w-full max-w-2xl rounded-2xl p-4 text-left sm:p-5"
      style={{ animationDelay: "120ms" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-sm font-semibold tracking-tight text-card-foreground">
            Workspace pulse
          </h2>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            · live from your saved chats
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-glow">
          <span
            className="animate-pulse-ring h-1.5 w-1.5 rounded-full bg-primary-glow"
            aria-hidden="true"
          />
          Live
        </span>
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-2 sm:gap-2.5">
        <StatTile
          icon={MessageSquareText}
          label="Chats"
          value={pulse.total}
          hint="Saved conversations"
          delay={0}
        />
        <StatTile
          icon={Pin}
          label="Pinned"
          value={pulse.pinned}
          hint="Kept close at hand"
          delay={60}
        />
        <StatTile
          icon={CalendarDays}
          label="Active"
          value={pulse.activeDays}
          hint="Days active this week"
          delay={120}
        />
      </div>

      <div className="mt-4 rounded-xl border border-border/80 bg-surface/45 px-3.5 pb-3 pt-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Last 7 days
          </p>
          <p className="text-[11px] tabular-nums text-muted-foreground">
            {pulse.weekTotal} {pulse.weekTotal === 1 ? "update" : "updates"}
          </p>
        </div>
        <div
          key={chartKey}
          className="mt-2.5 flex h-20 items-end gap-2"
          role="img"
          aria-label="Chat activity over the last 7 days"
        >
          {pulse.buckets.map((bucket, i) => {
            const height =
              bucket.count === 0 ? 6 : Math.max(16, Math.round((bucket.count / max) * 100));
            const isToday = i === pulse.buckets.length - 1;
            return (
              <div
                key={bucket.key}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
              >
                <div className="group relative flex h-full w-full items-end justify-center">
                  <span className="pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1 text-[11px] font-medium text-popover-foreground opacity-0 shadow-lg transition-[opacity,transform] duration-200 group-hover:-translate-y-[calc(100%+3px)] group-hover:opacity-100">
                    {bucket.count} {bucket.count === 1 ? "chat" : "chats"} · {bucket.fullLabel}
                  </span>
                  <div
                    className={`w-full max-w-[26px] origin-bottom rounded-md transition-[filter,opacity] duration-200 group-hover:brightness-125 ${
                      bucket.count === 0
                        ? "bg-border"
                        : isToday
                          ? "bg-linear-to-t from-primary to-primary-glow shadow-[0_0_16px_-2px_rgb(var(--primary-rgb)/0.75)]"
                          : "bg-linear-to-t from-primary/70 to-primary-glow/80"
                    }`}
                    style={{
                      height: `${height}%`,
                      animation: `bar-grow 0.6s cubic-bezier(0.22, 1, 0.36, 1) both`,
                      animationDelay: `${i * 55}ms`,
                    }}
                  />
                </div>
                <span
                  className={`text-[10px] font-semibold uppercase tracking-wide ${isToday ? "text-primary-glow" : "text-muted-foreground"}`}
                >
                  {bucket.label}
                </span>
              </div>
            );
          })}
        </div>
        {!hasActivity && (
          <p className="mt-2.5 text-center text-[11px] text-muted-foreground">
            Start a chat and your weekly activity will light up here.
          </p>
        )}
      </div>
    </section>
  );
}

export type Theme = "dark" | "light";
export type Accent = "electric" | "ice" | "cobalt" | "violet";

export const ACCENTS: { id: Accent; label: string; hint: string; swatch: string; glow: string }[] =
  [
    {
      id: "electric",
      label: "Electric",
      hint: "Signature Destro blue",
      swatch: "#1677FF",
      glow: "#45B6FF",
    },
    { id: "ice", label: "Ice", hint: "Cool arctic glow", swatch: "#45B6FF", glow: "#8FD8FF" },
    { id: "cobalt", label: "Cobalt", hint: "Deep royal blue", swatch: "#3B5BFF", glow: "#7F9DFF" },
    {
      id: "violet",
      label: "Violet",
      hint: "Orbit-ring indigo",
      swatch: "#7C5CFF",
      glow: "#A78BFA",
    },
  ];

const THEME_KEY = "destro-theme";
const ACCENT_KEY = "destro-accent";
const GLOW_KEY = "destro-glow";

function safeGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked — preference still applies for this session */
  }
}

export function isAccent(v: unknown): v is Accent {
  return v === "electric" || v === "ice" || v === "cobalt" || v === "violet";
}

export function getTheme(): Theme {
  return safeGet(THEME_KEY) === "light" ? "light" : "dark";
}

export function getAccent(): Accent {
  const v = safeGet(ACCENT_KEY);
  return isAccent(v) ? v : "electric";
}

export function getGlowEnabled(): boolean {
  return safeGet(GLOW_KEY) !== "off";
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Runs a theme mutation with a short cross-fade of colors on every element. */
export function withThemeTransition(apply: () => void) {
  if (typeof document === "undefined") {
    apply();
    return;
  }
  const root = document.documentElement;
  if (prefersReducedMotion()) {
    apply();
    return;
  }
  root.classList.add("theme-transition");
  apply();
  window.setTimeout(() => root.classList.remove("theme-transition"), 420);
}

export function setTheme(t: Theme) {
  safeSet(THEME_KEY, t);
  withThemeTransition(() => {
    document.documentElement.classList.toggle("dark", t === "dark");
  });
}

export function setAccent(a: Accent) {
  safeSet(ACCENT_KEY, a);
  withThemeTransition(() => {
    document.documentElement.dataset["accent"] = a;
  });
}

export function setGlowEnabled(on: boolean) {
  safeSet(GLOW_KEY, on ? "on" : "off");
  if (typeof document !== "undefined") {
    document.documentElement.dataset["glow"] = on ? "on" : "off";
  }
}

/** Applied in <head> before first paint so theme, accent and glow never flash. */
export const themeBootScript = `(function(){try{var d=document.documentElement;var t=localStorage.getItem('${THEME_KEY}');if(t==='light')d.classList.remove('dark');var a=localStorage.getItem('${ACCENT_KEY}');if(a==='ice'||a==='cobalt'||a==='violet')d.dataset.accent=a;if(localStorage.getItem('${GLOW_KEY}')==='off')d.dataset.glow='off';}catch(e){}})();`;

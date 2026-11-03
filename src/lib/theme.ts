export type Theme = "dark" | "light";
const KEY = "destro-theme";

export function getTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  return localStorage.getItem(KEY) === "light" ? "light" : "dark";
}

export function setTheme(t: Theme) {
  localStorage.setItem(KEY, t);
  document.documentElement.classList.toggle("dark", t === "dark");
}

export const themeBootScript = `try{if(localStorage.getItem('${KEY}')==='light')document.documentElement.classList.remove('dark')}catch(e){}`;

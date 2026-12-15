export type ThemeChoice = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "theme";
export const THEME_CHOICES: readonly ThemeChoice[] = ["light", "dark", "system"];

function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "light" || value === "dark" || value === "system";
}

/**
 * Runs inline in <head> before the page paints, so a saved dark theme never flashes light.
 * Keep it dependency-free: it is serialised into the HTML as a string.
 */
export const themeInitScript = `(function(){try{var c=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});` +
  `var d=c==="dark"||((c!=="light")&&window.matchMedia("(prefers-color-scheme: dark)").matches);` +
  `document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;

const listeners = new Set<() => void>();
const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

export function readThemeChoice(): ThemeChoice {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

/** Adds or removes the .dark class on <html> for a choice, resolving "system" from the OS setting. */
export function applyTheme(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && darkQuery().matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function setThemeChoice(choice: ThemeChoice) {
  try { window.localStorage.setItem(THEME_STORAGE_KEY, choice); } catch { /* storage unavailable */ }
  applyTheme(choice);
  listeners.forEach((listener) => listener());
}

/** useSyncExternalStore subscriber: other tabs, and OS changes while on "system". */
export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    applyTheme(readThemeChoice());
    listener();
  };
  const query = darkQuery();
  const onSystemChange = () => { if (readThemeChoice() === "system") applyTheme("system"); };
  window.addEventListener("storage", onStorage);
  query.addEventListener("change", onSystemChange);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    query.removeEventListener("change", onSystemChange);
  };
}

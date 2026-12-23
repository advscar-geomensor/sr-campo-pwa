const STORAGE_KEY = "sr_campo_color_scheme";

export function getStoredColorScheme(): "light" | "dark" {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === "light" || val === "dark") return val;
  } catch {
    // Ignore storage block
  }
  return "dark";
}

export function applyColorScheme(scheme: "light" | "dark"): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) meta.content = scheme;
  try {
    localStorage.setItem(STORAGE_KEY, scheme);
  } catch {
    // Ignore
  }
}

export function toggleColorScheme(): "light" | "dark" {
  const next = getStoredColorScheme() === "dark" ? "light" : "dark";
  applyColorScheme(next);
  return next;
}

export function initThemeSync(onUpdate?: (scheme: "light" | "dark") => void): void {
  applyColorScheme(getStoredColorScheme());
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      const s = getStoredColorScheme();
      applyColorScheme(s);
      onUpdate?.(s);
    }
  });
}

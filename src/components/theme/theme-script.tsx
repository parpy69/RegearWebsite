import { DEFAULT_THEME, THEME_STORAGE_KEY } from "@/lib/theme";

/**
 * Runs before paint so the saved theme class is on <html> before React hydrates.
 */
export function ThemeScript() {
  const script = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var d=${JSON.stringify(DEFAULT_THEME)};var t=localStorage.getItem(k);var theme=t==="light"||t==="dark"?t:d;var r=document.documentElement;r.classList.remove("dark","light");r.classList.add(theme);r.style.colorScheme=theme;}catch(e){document.documentElement.classList.add(${JSON.stringify(DEFAULT_THEME)});}})();`;

  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

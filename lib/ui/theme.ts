export type ThemePreference = "system" | "dark" | "light";
export const THEME_COOKIE = "veloquid-theme";
export function parseTheme(value: string | undefined): ThemePreference {
  return value === "dark" || value === "light" ? value : "system";
}
export function themeClass(pref: ThemePreference): string {
  return pref === "system" ? "" : pref;
}
export function themeCookie(pref: ThemePreference): string {
  return `${THEME_COOKIE}=${pref}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}

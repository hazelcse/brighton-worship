/**
 * Settings › Display: light or dark mode, the text size and the font, saved per person
 * (profiles.theme, text_size, font). The page applies them as `data-theme` / `data-text-size` / `data-font` on <html> (see
 * globals.css). A copy is kept in a cookie so the next page load gets them before it paints
 * (PREFS_SCRIPT, in the root layout's <head>), with no flash of the light theme.
 */
export type Theme = "light" | "dark";
export type TextSize = "small" | "default" | "large";

/** classic (the default): Geist, with Cormorant Garamond headings. mono: Spline Sans Mono for everything (see FONTS.md). */
export type AppFont = "mono" | "classic";

/** Each preference's name on <html> (data-*), with the value that's the default (no attribute). */
const DEFAULTS = { theme: "light", textSize: "default", font: "classic" } as const;
export type PrefName = keyof typeof DEFAULTS;

export const TEXT_SIZES: { value: TextSize; label: string; hint: string }[] = [
  { value: "small", label: "Small", hint: "Fits more on the screen" },
  { value: "default", label: "Default", hint: "The usual size" },
  { value: "large", label: "Large", hint: "Easier to read" },
];

export const FONTS: { value: AppFont; label: string; hint: string }[] = [
  { value: "classic", label: "Geist and Cormorant", hint: "The usual fonts" },
  { value: "mono", label: "Spline Sans Mono", hint: "Every letter the same width" },
];

/**
 * Settings › Display › Presentation Mode (profiles.presentation_nav): how presentation mode moves
 * through the songsheets. Only presentation mode reads it, so it isn't put on <html>.
 */
export type PresentationNav = "scroll" | "tap" | "swipe";

export const PRESENTATION_NAVS: { value: PresentationNav; label: string; hint: string }[] = [
  { value: "scroll", label: "Scroll", hint: "One long scroll" },
  { value: "tap", label: "Tap to flip", hint: "Tap the left or right third" },
  { value: "swipe", label: "Swipe to flip", hint: "Swipe left or right" },
];

export const asPresentationNav = (v: unknown): PresentationNav => (v === "tap" || v === "swipe" ? v : "scroll");

export const THEME_COOKIE = "bw-theme";
export const TEXT_SIZE_COOKIE = "bw-text-size";
export const FONT_COOKIE = "bw-font";
const COOKIES: Record<PrefName, string> = { theme: THEME_COOKIE, textSize: TEXT_SIZE_COOKIE, font: FONT_COOKIE };

export const asTheme = (v: unknown): Theme => (v === "dark" ? "dark" : "light");
export const asTextSize = (v: unknown): TextSize => (v === "small" || v === "large" ? v : "default");
export const asFont = (v: unknown): AppFont => (v === "mono" ? "mono" : "classic");

/** Runs in <head> before the page paints: copies the cookies onto <html>. */
export const PREFS_SCRIPT = `(function(){try{var c=document.cookie,d=document.documentElement,t=c.match(/(?:^|; )${THEME_COOKIE}=(\\w+)/),s=c.match(/(?:^|; )${TEXT_SIZE_COOKIE}=(\\w+)/),f=c.match(/(?:^|; )${FONT_COOKIE}=(\\w+)/);if(t&&t[1]==="dark")d.dataset.theme="dark";if(s&&(s[1]==="small"||s[1]==="large"))d.dataset.textSize=s[1];if(f&&f[1]==="mono")d.dataset.font="mono";}catch(e){}})();`;

/** Show a preference now and remember it on this device for the next page load. */
export function applyPref(name: PrefName, value: string) {
  const d = document.documentElement;
  if (value === DEFAULTS[name]) delete d.dataset[name];
  else d.dataset[name] = value;
  document.cookie = `${COOKIES[name]}=${value}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

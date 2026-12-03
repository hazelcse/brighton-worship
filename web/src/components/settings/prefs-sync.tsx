"use client";

import { useEffect } from "react";
import { applyPref, type AppFont, type TextSize, type Theme } from "@/lib/prefs";

/**
 * Brings this device in line with the display settings saved on their profile (e.g. dark mode
 * turned on from their phone): the cookie the <head> script reads is only this device's copy.
 */
export function PrefsSync({ theme, textSize, font }: { theme: Theme; textSize: TextSize; font: AppFont }) {
  useEffect(() => {
    const d = document.documentElement.dataset;
    if ((d.theme ?? "light") !== theme) applyPref("theme", theme);
    if ((d.textSize ?? "default") !== textSize) applyPref("textSize", textSize);
    if ((d.font ?? "classic") !== font) applyPref("font", font);
  }, [theme, textSize, font]);
  return null;
}

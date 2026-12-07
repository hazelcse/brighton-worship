"use client";

import { useState, useTransition } from "react";
import { FONTS, PRESENTATION_NAVS, TEXT_SIZES, applyPref, type AppFont, type PresentationNav, type TextSize } from "@/lib/prefs";
import { setDisplayPref } from "@/app/(app)/settings/actions";

/** Settings › Font Size and Type: radio rows; the page changes as soon as one is picked. */
function PrefPicker<V extends string>({
  name,
  options,
  initial,
  canSave,
}: {
  name: "textSize" | "font" | "presentationNav";
  options: { value: V; label: string; hint: string }[];
  initial: V;
  canSave: boolean;
}) {
  const [chosen, setChosen] = useState<V>(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const pick = (v: V) => {
    setChosen(v);
    setMessage(null);
    // Presentation mode reads its own when it opens: nothing to show on this page.
    if (name !== "presentationNav") applyPref(name, v);
    if (canSave)
      start(async () => {
        const r = await setDisplayPref(name, v);
        setMessage({ ok: r.ok, text: r.message ?? "" });
      });
  };
  return (
    <div className="space-y-2">
      {options.map((s) => (
        <label
          key={s.value}
          className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent/5"
        >
          <input type="radio" name={name} value={s.value} checked={chosen === s.value} onChange={() => pick(s.value)} className="accent-accent" />
          <span className="flex-1 font-medium">{s.label}</span>
          <span className="text-xs text-muted">{s.hint}</span>
        </label>
      ))}
      {message && !pending && (
        <p role="status" className={`text-sm ${message.ok ? "text-muted" : "text-danger"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

export function TextSizePicker({ initial, canSave }: { initial: TextSize; canSave: boolean }) {
  return <PrefPicker name="textSize" options={TEXT_SIZES} initial={initial} canSave={canSave} />;
}

export function PresentationNavPicker({ initial, canSave }: { initial: PresentationNav; canSave: boolean }) {
  return <PrefPicker name="presentationNav" options={PRESENTATION_NAVS} initial={initial} canSave={canSave} />;
}

export function FontPicker({ initial, canSave }: { initial: AppFont; canSave: boolean }) {
  return <PrefPicker name="font" options={FONTS} initial={initial} canSave={canSave} />;
}

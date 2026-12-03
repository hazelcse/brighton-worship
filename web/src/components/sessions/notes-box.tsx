"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { bulletOnEnter, bulletOnType } from "@/lib/notes";

/**
 * A song's notes, written like the sequence: no box, 12px on 24px lines, growing with what's typed.
 * "- " at the start of a line becomes a bullet point (•), and Enter on one starts the next.
 * Controlled (value + onChange: the session editor) or a plain form field (name + defaultValue: the
 * song details form).
 */
export function NotesBox({
  id,
  name,
  value,
  defaultValue = "",
  onChange,
  maxLength,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (notes: string) => void;
  maxLength?: number;
}) {
  const [own, setOwn] = useState(defaultValue);
  const text = value ?? own;
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const set = (v: string) => {
    setOwn(v);
    onChange?.(v);
  };
  return (
    <textarea
      ref={ref}
      id={id}
      name={name}
      rows={1}
      maxLength={maxLength}
      value={text}
      onChange={(e) => {
        bulletOnType(e.currentTarget);
        set(e.currentTarget.value);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
        const el = e.currentTarget;
        if (!bulletOnEnter(el)) return;
        e.preventDefault();
        set(el.value);
      }}
      // Ghost text: how bullet points are written ("- " turns into a • as it's typed).
      placeholder={"- Start with keys only\n- Drums in at the chorus"}
      className="block w-full resize-none overflow-hidden bg-transparent p-0 text-xs font-normal leading-6 outline-none placeholder:text-muted/70"
    />
  );
}

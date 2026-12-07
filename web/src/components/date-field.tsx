"use client";

import { useEffect, useRef, useState } from "react";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-08" -> "08 Dec 2026" (DD MON YYYY). Empty for anything else. */
export function formatDdMonYyyy(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return "";
  return `${m[3]} ${MONTHS[+m[2]! - 1]} ${m[1]}`;
}

const pad = (n: number) => String(n).padStart(2, "0");
const realDay = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/**
 * What someone typed, as YYYY-MM-DD, or null if it isn't a date. Takes "8 Dec 2026", "08 december
 * 2026", "8-Dec-2026", "08/12/2026" (day first) and "2026-12-08".
 */
export function parseDdMonYyyy(text: string): string | null {
  const t = text.trim().toLowerCase();
  let y: number, m: number, d: number;
  let r: RegExpExecArray | null;
  if ((r = /^(\d{1,2})[\s\-/.,]*([a-z]{3,})\.?[\s\-/.,]*(\d{4})$/.exec(t))) {
    const i = MONTHS.findIndex((name) => r![2]!.startsWith(name.toLowerCase()));
    if (i === -1) return null;
    [d, m, y] = [+r[1]!, i + 1, +r[3]!];
  } else if ((r = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(t))) {
    [d, m, y] = [+r[1]!, +r[2]!, +r[3]!];
  } else if ((r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) {
    [y, m, d] = [+r[1]!, +r[2]!, +r[3]!];
  } else return null;
  return realDay(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/**
 * A date box in DD MON YYYY ("08 Dec 2026"), whatever the browser's locale. Type the date, or use the
 * calendar button for the browser's own date picker. `value` and `onChange` are YYYY-MM-DD, like a
 * date input's.
 */
export function DateField({
  value,
  onChange,
  min,
  max,
  required,
  className = "",
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (ymd: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const [text, setText] = useState(() => formatDdMonYyyy(value));
  const textRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);

  // Changed from outside (the picker, or another field moving it on): show the new date. Only when
  // the value changes, not while typing.
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    if (parseDdMonYyyy(text) !== value) setText(formatDdMonYyyy(value));
  }

  // A typed date that isn't one, or is out of range, stops the form being sent, with a message.
  const parsed = parseDdMonYyyy(text);
  const problem = !text.trim()
    ? required
      ? "Choose a date."
      : ""
    : !parsed
      ? "Enter a date like 08 Dec 2026."
      : min && parsed < min
        ? `Choose ${formatDdMonYyyy(min)} or later.`
        : max && parsed > max
          ? `Choose ${formatDdMonYyyy(max)} or earlier.`
          : "";
  useEffect(() => {
    textRef.current?.setCustomValidity(problem);
  }, [problem]);

  function openPicker() {
    const el = pickerRef.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
    }
  }

  return (
    <span className="relative block">
      <input
        ref={textRef}
        type="text"
        inputMode="text"
        autoComplete="off"
        placeholder="DD MON YYYY"
        aria-label={ariaLabel}
        required={required}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const ymd = parseDdMonYyyy(e.target.value);
          if (ymd && ymd !== value) onChange(ymd);
        }}
        // Tidy what was typed into the usual form ("8 december 2026" -> "08 Dec 2026").
        onBlur={() => parsed && setText(formatDdMonYyyy(parsed))}
        className={`${className} pr-10`}
      />
      <button
        type="button"
        onClick={openPicker}
        aria-label="Open calendar"
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-muted hover:text-foreground"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="4.5" width="18" height="16.5" rx="2" />
          <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
        </svg>
      </button>
      {/* The browser's own picker, opened by the button: hidden, under the box so it pops up there. */}
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden
        value={value}
        min={min}
        max={max}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="pointer-events-none absolute bottom-0 left-0 h-px w-full opacity-0"
      />
    </span>
  );
}

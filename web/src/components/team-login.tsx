"use client";

import { useEffect, useState } from "react";

const CYCLE_MS = 3000;

/**
 * The landing page's title and picture. "Brighton" sits over the team word in italic; the word
 * cycles every three seconds through the kinds of team that exist ("Worship" → "Media" → ...) and
 * the picture follows it: a mic for Worship, a camera for Media. It's only a title: logging in opens
 * the person's own team whichever word is showing (see signIn). `children` (the Log in pill, the
 * late-night message) goes under the title.
 */
export function TeamLanding({ words, children }: { words: string[]; children?: React.ReactNode }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (words.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % words.length), CYCLE_MS);
    return () => clearInterval(id);
  }, [words.length]);

  const word = words[index] ?? "Worship";

  return (
    <>
      {/* Two-column screens only; on phones the word turns amber instead. */}
      <div className="hidden lg:order-last lg:block lg:w-64 xl:w-80">
        <div key={word} className="motion-safe:animate-[quarter-flip_180ms_ease-out]">
          {word === "Media" ? <CameraIcon /> : <MicIcon />}
        </div>
      </div>
      <div>
        <h1 className="font-display text-6xl font-semibold leading-[0.95] tracking-tight sm:text-8xl xl:text-9xl">
          Brighton
          <span key={word} className="block italic text-accent motion-safe:animate-[quarter-flip_180ms_ease-out] lg:text-foreground">
            {word}
          </span>
        </h1>
        {children}
      </div>
    </>
  );
}

/* Line-drawn, round caps, amber: the same quiet single-weight style as Setlist's icons. They rock a
   few degrees a tick at a time (`team-icon-tick` in globals.css). */
const STROKE = { fill: "none", stroke: "var(--accent)", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** A handheld singing mic: ball grille, collar and tapered handle, held at a slant. */
function MicIcon() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className="block w-full">
      <g className="team-icon-tick" {...STROKE}>
        <g transform="rotate(-28 50 50)">
          <circle cx="50" cy="26" r="16" />
          <path d="M34.5 22h31M34.5 30h31M42 11.5v29M58 11.5v29" opacity="0.45" />
          <rect x="39" y="42" width="22" height="8" rx="2" />
          <path d="M41 50l4.5 38a4.5 4.5 0 0 0 9 0l4.5-38" />
        </g>
      </g>
    </svg>
  );
}

/** An old film (movie) camera: two reels on top, a boxy body and a lens hood. */
function CameraIcon() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className="block w-full">
      <g className="team-icon-tick" {...STROKE}>
        <g transform="translate(-2 6)">
          <circle cx="31" cy="25" r="13" />
          <circle cx="31" cy="25" r="3.5" opacity="0.45" />
          <circle cx="60" cy="25" r="13" />
          <circle cx="60" cy="25" r="3.5" opacity="0.45" />
          <rect x="16" y="40" width="60" height="36" rx="6" />
          <path d="M76 52l16-9v30l-16-9z" />
          <path d="M26 52h14" opacity="0.45" />
        </g>
      </g>
    </svg>
  );
}

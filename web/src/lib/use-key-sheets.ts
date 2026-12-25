"use client";

import { useEffect, useRef, useState } from "react";

export type SheetBlob = { blob: Blob; name: string };

/** Every other key, nearest to `from` first (a semitone up, one down, two up...). 0 is the sheet's own key. */
function nearestFirst(from: number): number[] {
  const steps = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];
  return steps.map((s) => (from + s + 12) % 12).filter((n) => n !== 0);
}

/**
 * A song's transposed songsheets, kept in memory so changing key is instant (27 Dec 2026, owner's
 * request). `srcOf(shift)`: where the sheet that many semitones up is. The one at `shift` is fetched
 * once `settled`. From when `open` (the transpose popup) is first true, the others are too, nearest
 * first and one at a time (each new key is about a second's work for the worker), until all are here
 * or the page is left. Just looking at a song fetches nothing.
 */
export function useKeySheets(srcOf: (shift: number) => string, shift: number, settled: boolean, open: boolean) {
  const [sheets, setSheets] = useState<Record<string, SheetBlob>>({});
  const [failed, setFailed] = useState<{ src: string; message: string } | null>(null);
  const [preload, setPreload] = useState(false);
  if (open && !preload) setPreload(true);

  const kept = useRef(new Map<string, SheetBlob>());
  const fetching = useRef(new Map<string, Promise<SheetBlob>>());
  const now = useRef({ srcOf, shift });
  useEffect(() => {
    now.current = { srcOf, shift };
  });

  // Leaving the page: the next visit only preloads once transpose is tapped again.
  useEffect(() => () => setPreload(false), []);

  const get = useRef((src: string) => {
    const already = fetching.current.get(src);
    if (already) return already;
    const p = fetchSheet(src)
      .then((sheet) => {
        kept.current.set(src, sheet);
        setSheets((s) => ({ ...s, [src]: sheet }));
        return sheet;
      })
      .finally(() => fetching.current.delete(src));
    fetching.current.set(src, p);
    return p;
  });

  const src = shift ? srcOf(shift) : null;
  const [forSrc, setForSrc] = useState(src);
  if (forSrc !== src) {
    setForSrc(src);
    setFailed(null); // coming back to a key that failed tries it again
  }
  useEffect(() => {
    if (!src || !settled || kept.current.has(src)) return;
    let left = false;
    get.current(src).catch((e) => !left && setFailed({ src, message: e instanceof Error ? e.message : String(e) }));
    return () => {
      left = true;
    };
  }, [src, settled]);

  useEffect(() => {
    if (!preload) return;
    let left = false;
    (async () => {
      while (!left) {
        // The key being waited for goes first.
        await Promise.allSettled(fetching.current.values());
        if (left) return;
        const next = nearestFirst(now.current.shift).map(now.current.srcOf).find((s) => !kept.current.has(s));
        if (!next) return;
        await get.current(next);
      }
      // One failed: leave the rest to be fetched when they're picked, rather than keep trying.
    })().catch(() => {});
    return () => {
      left = true;
    };
  }, [preload]);

  return { sheet: src ? sheets[src] : undefined, error: failed && failed.src === src ? failed.message : null };
}

async function fetchSheet(src: string): Promise<SheetBlob> {
  const res = await fetch(src);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "The songsheet couldn't be loaded.");
  const name = res.headers.get("x-file-name");
  return { blob: await res.blob(), name: name ? decodeURIComponent(name) : "Songsheet.pdf" };
}

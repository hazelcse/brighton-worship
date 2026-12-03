"use client";

import { LANGUAGE_OPTIONS, MultiFilterMenu, TYPE_OPTIONS } from "@/components/filter-menu";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { scanPendingSongsheets } from "@/app/(app)/songs/actions";
import { PreviewDialog } from "@/components/songs/songsheet-preview";
import { UploadDialog } from "@/components/songs/upload-dialog";
import { AddMenu } from "@/components/songs/add-menu";
import { searchSongs, songIndex } from "@/lib/song-search";

type SongType = "praise" | "worship" | "praise_worship";
type Card = {
  id: string;
  title: string;
  artist: string | null;
  lyrics: string;
  /** Toneless pinyin of a Chinese title ("zhu ni shi wo li liang"), "" otherwise. */
  titlePinyin: string;
  type: SongType | null;
  themes: string[];
  language: "en" | "zh";
  bpm: number | null;
  keys: string[];
  needsReview: boolean;
  missingFromDrive: boolean;
  versionId: string | null;
  previewPages: number | null;
};

const TYPE_LABEL: Record<SongType, string> = { praise: "Praise", worship: "Worship", praise_worship: "Praise / Worship" };

/** The thin rule down the left of each table column after the first. */
const CELL_RULE = "border-l border-border";
/** The title column: first on phones (no rule, the page's 16px left padding), ruled from 640px. */
const TITLE_CELL = "pl-4 pr-3 sm:border-l sm:border-border sm:px-3";

type SortKey = "order" | "title" | "type" | "themes" | "bpm";
/** What each sortable column sorts on (null = empty, always last). Title sorts by title, then artist. */
const SORT_VALUE: Record<Exclude<SortKey, "order">, (s: Card) => string | number | null> = {
  title: (s) => `${s.title}\u0000${s.artist ?? ""}`,
  type: (s) => (s.type ? TYPE_LABEL[s.type] : null),
  themes: (s) => (s.themes.length ? s.themes.join(", ").toLowerCase() : null),
  bpm: (s) => s.bpm,
};

const select =
  "h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";

export function SongGallery({
  songs,
  pendingScans,
  canCreate,
  canReview,
  canTranspose,
  driveSync,
  updates,
}: {
  songs: Card[];
  pendingScans: number;
  canCreate: boolean;
  canReview: boolean;
  canTranspose: boolean;
  /** Google Drive sync button (only when Drive is set up and the user can add songs). */
  driveSync?: React.ReactNode;
  /** The "Updates" button, for people who get song library updates. */
  updates?: React.ReactNode;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  // Tick boxes in the Filters menu: nothing ticked in a group = no filter on it.
  const [type, setType] = useState<string[]>([]);
  const [language, setLanguage] = useState<string[]>([]);
  const [artist, setArtist] = useState<string[]>([]);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [missingOnly, setMissingOnly] = useState(false);
  const [scanning, setScanning] = useState(pendingScans > 0);
  const deferredQuery = useDeferredValue(query);
  const [viewing, setViewing] = useState<Card | null>(null);
  const started = useRef(false);

  // Scan songsheets that were uploaded but not scanned yet (only new ones, never the whole library).
  useEffect(() => {
    if (pendingScans === 0 || started.current) return;
    started.current = true;
    scanPendingSongsheets()
      .then(() => router.refresh())
      .catch(() => {})
      .finally(() => setScanning(false));
  }, [pendingScans, router]);

  // Each song's title, artist and lyrics ready for matching (worked out once).
  const index = useMemo(() => songIndex(songs), [songs]);

  // The filters first, then the search (see lib/song-search.ts for how it matches and ranks).
  const { list: filtered, lyricHit, bpmHit } = useMemo(() => {
    const kept = songs.filter((s) => {
      if (type.length && !(s.type && type.includes(s.type))) return false;
      if (language.length && !language.includes(s.language)) return false;
      if (artist.length && !artist.includes(s.artist?.trim() ?? "")) return false;
      if (reviewOnly && !s.needsReview) return false;
      if (missingOnly && !s.missingFromDrive) return false;
      return true;
    });
    return searchSongs(kept, index, deferredQuery);
  }, [songs, index, deferredQuery, type, language, artist, reviewOnly, missingOnly]);

  // Tapping a column header (anywhere in its cell) sorts by it, A→Z / low→high; tapping it again flips to Z→A / high→low.
  // "#" sorts by the list's own order (A–Z, or best search match first). Nothing tapped = that order.
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean } | null>(null);
  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const list = [...filtered];
    if (sort.key !== "order") {
      const value = SORT_VALUE[sort.key];
      list.sort((a, b) => {
        const x = value(a);
        const y = value(b);
        // Songs with nothing in that column go last either way.
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: "base", numeric: true });
        return sort.desc ? -c : c;
      });
    } else if (sort.desc) list.reverse();
    return list;
  }, [filtered, sort]);
  // Each song keeps its number from the list's own order, so sorting moves the numbers with the songs.
  const number = useMemo(() => new Map(filtered.map((s, i) => [s.id, i + 1])), [filtered]);
  const sortBy = (key: SortKey) => setSort((cur) => ({ key, desc: cur?.key === key ? !cur.desc : false }));
  const header = (key: SortKey, label: string, pad = "px-3") => {
    const on = sort?.key === key;
    return (
      <button
        type="button"
        onClick={() => sortBy(key)}
        aria-label={`Sort by ${key === "order" ? "list order" : label}${on ? (sort.desc ? ", descending" : ", ascending") : ""}`}
        className={`flex w-full items-center gap-1 py-2.5 text-left transition hover:text-foreground ${pad} ${on ? "font-medium text-foreground" : ""}`}
      >
        {/* The label fills the cell, so the ▲/▼ sits at the cell's right edge. */}
        <span className={`min-w-0 flex-1 truncate ${key === "order" ? "text-center" : ""}`}>{label}</span>
        {on && (
          <svg className="shrink-0" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={sort.desc ? "m6 9 6 6 6-6" : "m6 15 6-6 6 6"} />
          </svg>
        )}
      </button>
    );
  };
  const ariaSort = (key: SortKey) => (sort?.key === key ? (sort.desc ? "descending" : "ascending") : undefined);

  const reviewCount = songs.filter((s) => s.needsReview).length;
  const missingCount = songs.filter((s) => s.missingFromDrive).length;
  const anyFilter = query || type.length || language.length || artist.length || reviewOnly || missingOnly;
  // Every artist in the library, A–Z, for the Filters menu's Artist list.
  const artistOptions = useMemo(
    () =>
      [...new Set(songs.map((s) => s.artist?.trim()).filter((a): a is string => !!a))]
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
        .map((a) => ({ value: a, label: a })),
    [songs],
  );

  // "12 of 368 songs": in the toolbar on phones, on its own line from 768px. "Clear filters" follows
  // it from 768px only; on phones it's at the bottom of the Filters dropdown instead.
  const clearAll = () => {
    setQuery("");
    setType([]);
    setLanguage([]);
    setArtist([]);
    setReviewOnly(false);
    setMissingOnly(false);
  };
  const count = (withClear: boolean) => (
    <>
      {filtered.length} of {songs.length} songs
      {withClear && anyFilter && (
        <button
          type="button"
          onClick={clearAll}
          className="ml-3 underline underline-offset-2 hover:text-foreground"
        >
          Clear filters
        </button>
      )}
    </>
  );

  return (
    <div className="space-y-5">
      {/* One row from 768px up (see PAGE-LAYOUTS.md): the search takes the space left over and
          nothing else wraps or shrinks. The Filters icon sits inside the search box. On phones the
          search, Drive sync, the bell and the + share the first row (CSS order), so the table sits
          right under the search as on Team; only Missing wraps beneath. */}
      <div data-songbank-toolbar className="flex flex-wrap items-center gap-2 md:flex-nowrap">
          {/* The search box, with the Filters icon inside its right end (orange while a filter is on). */}
          <div className="relative min-w-0 flex-1 max-md:order-1 md:min-w-40">
            <label className="block">
              <span className="sr-only">Search songs by title, artist, lyrics or BPM</span>
              <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, artist, lyrics, BPM"
                className={`${select} w-full pl-9 pr-11`}
              />
            </label>
            {/* Tick boxes: several languages, types or artists at once (the "all" choices are left out:
                nothing ticked in a group means all). */}
            <MultiFilterMenu
              // z-30: its translate makes its own layer, so without it the dropdown slid under the
              // toolbar buttons that come after it (Updates, +) on phones.
              className="absolute right-1 top-1/2 z-30 -translate-y-1/2"
              // Its "Clear filters" clears everything (search and Missing too), as the count line's does.
              onClearAll={anyFilter ? clearAll : undefined}
              inField
              groups={[
                { id: "language", label: "Language", options: LANGUAGE_OPTIONS.filter((o) => o.value), values: language, onChange: setLanguage },
                { id: "type", label: "Type", options: TYPE_OPTIONS.filter((o) => o.value), values: type, onChange: setType },
                { id: "artist", label: "Artist", options: artistOptions, values: artist, onChange: setArtist },
                // Songs needing review (was the "!" button): for people who can review, when there are any.
                ...(canReview && reviewCount > 0
                  ? [
                      {
                        id: "status",
                        label: "Status",
                        options: [{ value: "review", label: `Needs review (${reviewCount})` }],
                        values: reviewOnly ? ["review"] : [],
                        onChange: (v: string[]) => setReviewOnly(v.includes("review")),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
          {/* Phones: end the search row here. */}
          <div className="basis-full max-md:order-4 md:hidden" aria-hidden />
          {canReview && missingCount > 0 && (
            <button
              type="button"
              aria-pressed={missingOnly}
              onClick={() => setMissingOnly((v) => !v)}
              className="flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-surface px-3 text-sm aria-pressed:border-stone-500 aria-pressed:bg-stone-100 max-md:order-5"
            >
              <span className="h-2 w-2 rounded-full bg-stone-500" aria-hidden />
              <span className="hidden xl:inline">Missing from Drive</span>
              <span className="xl:hidden">Missing</span> ({missingCount})
            </button>
          )}
        <div className="ml-auto flex shrink-0 items-center gap-2 max-md:order-2">
          {canCreate && driveSync && <div className="mr-1 shrink-0">{driveSync}</div>}
          {updates}
        </div>
        {/* The +: last on the row from 768px and on phones. */}
        {(canCreate || canTranspose) && (
          <div className="shrink-0 max-md:order-3">
            {canCreate ? <UploadDialog addMenu={{ canTranspose }} /> : <AddMenu canTranspose />}
          </div>
        )}
      </div>

      <div className={`${scanning ? "flex" : "hidden md:flex"} items-center justify-between text-sm text-muted`}>
        <p className="hidden md:block">{count(true)}</p>
        {scanning && <p role="status">Scanning {pendingScans} new songsheet{pendingScans === 1 ? "" : "s"}…</p>}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
          {songs.length === 0 ? "No songs yet. Upload a songsheet to get started." : "No songs match these filters."}
        </p>
      ) : (
        // A library table (asked for 1 Dec 2026, after a music-library layout): #, title over artist,
        // type, themes, BPM, then the view-songsheet eye. Clicking a row opens the song. Thin column
        // rules; only the title is medium weight, everything else small and muted. Phones (below 640px)
        // show only Title and the eye; Themes also hides below 768px.
        // Edge to edge of the window (out through the page padding), with lines above and below only.
        <div className="-mx-4 border-y border-border bg-surface sm:-mx-6">
          <table className="w-full table-fixed border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th scope="col" aria-sort={ariaSort("order")} className="hidden w-16 p-0 font-normal sm:table-cell">{header("order", "#", "pl-6 pr-2")}</th>
                <th scope="col" aria-sort={ariaSort("title")} className={`${TITLE_CELL} !p-0 font-normal`}>{header("title", "Title", "pl-4 pr-3 sm:px-3")}</th>
                <th scope="col" aria-sort={ariaSort("type")} className={`${CELL_RULE} hidden w-44 p-0 font-normal sm:table-cell`}>{header("type", "Type")}</th>
                <th scope="col" aria-sort={ariaSort("themes")} className={`${CELL_RULE} hidden w-[34%] p-0 font-normal md:table-cell`}>{header("themes", "Themes")}</th>
                <th scope="col" aria-sort={ariaSort("bpm")} className={`${CELL_RULE} hidden w-20 p-0 font-normal sm:table-cell`}>{header("bpm", "BPM")}</th>
                <th scope="col" className={`${CELL_RULE} w-14 sm:w-16`}>
                  <span className="sr-only">Songsheet</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((s) => (
                <tr key={s.id} onClick={() => router.push(`/songs/${s.id}`)} className="group cursor-pointer transition hover:bg-background">
                  <td className="hidden py-2 pl-6 pr-2 text-center text-xs tabular-nums text-muted sm:table-cell">{number.get(s.id)}</td>
                  <td className={`${TITLE_CELL} py-2`}>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Link
                        href={`/songs/${s.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="truncate font-medium outline-none group-hover:text-accent focus-visible:underline"
                      >
                        {s.title}
                      </Link>
                      {canReview && s.missingFromDrive && <span className="h-2 w-2 shrink-0 rounded-full bg-stone-500" title="Missing from Google Drive" aria-label="Missing from Google Drive" />}
                      {canReview && s.needsReview && <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" title="Needs review" aria-label="Needs review" />}
                    </div>
                    <p className="truncate text-xs text-muted">
                      {s.artist || "Unknown artist"}
                      {lyricHit.has(s.id) && <> · Lyrics match</>}
                    </p>
                  </td>
                  <td className={`${CELL_RULE} hidden px-3 py-2 sm:table-cell`}>
                    <span className="text-[13px] text-foreground/90">{s.type ? TYPE_LABEL[s.type] : "–"}</span>
                  </td>
                  <td className={`${CELL_RULE} hidden px-3 py-2 text-[13px] text-foreground/90 md:table-cell`}>
                    {s.themes.length ? <p className="line-clamp-2">{s.themes.join(", ").toLowerCase()}</p> : "–"}
                  </td>
                  <td className={`${CELL_RULE} hidden px-3 py-2 text-[13px] tabular-nums sm:table-cell ${bpmHit.has(s.id) ? "text-accent" : "text-foreground/90"}`}>{s.bpm ?? "–"}</td>
                  <td className={`${CELL_RULE} pr-2 text-center sm:pr-4`}>
                    {s.versionId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewing(s);
                        }}
                        aria-label={`View ${s.title} songsheet`}
                        title="View songsheet"
                        className="rounded-lg p-1.5 text-muted transition hover:bg-surface hover:text-foreground"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PreviewDialog
        open={viewing !== null}
        onClose={() => setViewing(null)}
        versionId={viewing?.versionId ?? null}
        previewPages={viewing?.previewPages ?? null}
        title={viewing?.title ?? ""}
      />
    </div>
  );
}

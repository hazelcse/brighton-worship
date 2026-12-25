"use client";

import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { DownloadIcon } from "@/components/songs/pdf-viewer-dialog";
import { SongPanel } from "@/components/songs/song-panels";

const option = "flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-background disabled:opacity-50 sm:px-5";

/**
 * Around the song page's songsheet. Phones and tablets (below 1024px): tapping the sheet opens a
 * popup to download it, in the key it's showing, as a PDF or Word file, or view it full size
 * (26 Dec 2026, owner's request). From 1024px a click still opens it full size straight away.
 */
export function SheetTapPopup({ title, pdfHref, docxHref, children }: { title: string; pdfHref: string; docxHref: string; children: ReactNode }) {
  const id = `sheet-tap-${useId()}`;
  const [busy, setBusy] = useState<"PDF" | "Word" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The page that was tapped: "View full size" passes the tap on to it. */
  const page = useRef<HTMLButtonElement | null>(null);
  const passOn = useRef(false);
  const popup = () => document.getElementById(id) as HTMLDialogElement | null;

  function onTap(e: MouseEvent) {
    if (passOn.current || window.matchMedia("(min-width: 1024px)").matches) return;
    const target = e.target as Element;
    const button = target.closest("button");
    // The full-size viewer is inside the sheet too; its own buttons are left alone.
    if (!button || target.closest("dialog")) return;
    e.stopPropagation();
    page.current = button;
    setError(null);
    popup()?.showModal();
  }

  // Fetched rather than linked to: a transposed sheet can take a few seconds, or fail.
  async function download(format: "PDF" | "Word", href: string) {
    setBusy(format);
    setError(null);
    try {
      const res = await fetch(href);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "The songsheet couldn't be downloaded.");
      const name = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("content-disposition") ?? "")?.[1];
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name ? decodeURIComponent(name) : `${title}.${format === "PDF" ? "pdf" : "docx"}`;
      document.body.append(a);
      a.click();
      a.remove();
      // Phones can still be reading it just after the click.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      popup()?.close();
    } catch (e) {
      setError(e instanceof TypeError ? "Couldn't connect. Check your internet and try again." : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  function viewFullSize() {
    popup()?.close();
    passOn.current = true;
    page.current?.click();
    passOn.current = false;
  }

  return (
    <>
      <div onClickCapture={onTap}>{children}</div>
      <SongPanel id={id} title={title}>
        <div className="py-1">
          <button type="button" disabled={busy !== null} onClick={() => download("PDF", pdfHref)} className={option}>
            <DownloadIcon />
            {busy === "PDF" ? "Downloading…" : "Download PDF"}
          </button>
          <button type="button" disabled={busy !== null} onClick={() => download("Word", docxHref)} className={option}>
            <DownloadIcon />
            {busy === "Word" ? "Downloading…" : "Download Word (.docx)"}
          </button>
          <button type="button" onClick={viewFullSize} className={option}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
            </svg>
            View full size
          </button>
          {error && (
            <p role="alert" className="px-4 py-2 text-sm text-danger sm:px-5">
              {error}
            </p>
          )}
        </div>
      </SongPanel>
    </>
  );
}

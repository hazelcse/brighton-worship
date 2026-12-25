"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFWorker, RenderTask } from "pdfjs-dist";
import { NO_CROP, marginsOf, sheetCrops, type Crop, type Margins } from "@/lib/sheet-crop";
import { NoteLoader } from "@/components/note-loader";

/**
 * A PDF songsheet in a full-height popup, with "Open in new tab" and a download button at the top
 * right. `src` is fetched (it can be slow: a sheet may be transposed on the way), or is already a
 * blob: URL. `fileName` names the download; a response's X-File-Name header is used if it has one.
 *
 * The pages are drawn with pdf.js rather than shown in an <iframe>: phone browsers have no inline
 * PDF viewer (Android Chrome shows a grey "Open" box that can't open a blob: URL; iOS shows only
 * the first page).
 */
export function PdfViewerDialog({ src, title, fileName, onClose }: { src: string; title: string; fileName?: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { file, error } = usePdfFile(src, title, fileName);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={`${title} songsheet`}
      className="m-auto h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-4xl overflow-hidden rounded-2xl bg-surface p-0 text-foreground shadow-2xl sm:w-[calc(100%-2rem)]"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <h2 className="min-w-0 flex-1 truncate font-display text-base font-semibold sm:text-2xl">{title}</h2>
          {file && (
            <>
              <a href={file.url} target="_blank" rel="noopener noreferrer" className="hidden shrink-0 text-sm text-accent underline-offset-2 hover:underline sm:inline">
                Open in new tab
              </a>
              <a
                href={file.url}
                download={file.name}
                aria-label="Download PDF"
                title="Download PDF"
                className="shrink-0 rounded-full p-2 text-muted hover:bg-background hover:text-foreground"
              >
                <DownloadIcon />
              </a>
            </>
          )}
          <button type="button" aria-label="Close" onClick={() => ref.current?.close()} className="-mr-2 shrink-0 rounded-full p-2 text-muted hover:bg-background">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        {file ? <PdfPages data={file.blob} title={title} /> : error ? <Status>{error}</Status> : <Loading />}
      </div>
    </dialog>
  );
}

/**
 * A PDF songsheet shown inline, its pages stacked at the width they're given, like a song bank
 * songsheet's preview: tap a page to open it full size (PdfViewerDialog, without fetching it again).
 * flush: the pages fill their card (no frame of their own, ruled apart instead of gapped).
 */
export function PdfSheetPreview({ src, title, fileName, flush = false }: { src: string; title: string; fileName?: string; flush?: boolean }) {
  const { file, error } = usePdfFile(src, title, fileName);
  if (error) return <p className="rounded-lg bg-background p-4 text-sm text-muted">{error}</p>;
  if (!file) return <InlineLoading flush={flush} />;
  return <PdfBlobPreview blob={file.blob} title={title} fileName={file.name} flush={flush} />;
}

/** PdfSheetPreview for a PDF that's already here. Given another one, the pages on show stay until it's drawn. */
export function PdfBlobPreview({ blob, title, fileName, flush = false }: { blob: Blob; title: string; fileName: string; flush?: boolean }) {
  const [openUrl, setOpenUrl] = useState<string | null>(null);
  return (
    <div>
      <PdfPages data={blob} title={title} inline flush={flush} onOpen={() => setOpenUrl(URL.createObjectURL(blob))} />
      {openUrl && (
        <PdfViewerDialog
          src={openUrl}
          title={title}
          fileName={fileName}
          onClose={() => {
            URL.revokeObjectURL(openUrl);
            setOpenUrl(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * A PDF songsheet's pages, stacked inline, with nothing to tap. `onSettled`: fetched, or it couldn't
 * be. `zoom`: how far it's magnified (by a transform around it), so pages on screen are drawn finer.
 * `overlay`: drawn over each page (0-based), the same size as it (presentation mode's handwriting).
 */
export function PdfSheet({ src, title, zoom, onSettled, overlay }: { src: string; title: string; zoom?: number; onSettled: () => void; overlay?: (page: number) => React.ReactNode }) {
  const { file, error } = usePdfFile(src, title);
  const settled = Boolean(file || error);
  const tell = useRef(onSettled);
  useEffect(() => {
    tell.current = onSettled;
  });
  useEffect(() => {
    if (settled) tell.current();
  }, [settled]);
  if (error) return <p className="rounded-lg bg-surface p-4 text-sm text-muted">{title}: {error}</p>;
  return file ? <PdfPages data={file.blob} title={title} inline zoom={zoom} overlay={overlay} /> : <InlineLoading />;
}

/** flush: in a sheet's full-width card; stays in view when that's scrolled. */
export function InlineLoading({ flush = false }: { flush?: boolean }) {
  return (
    <div className={`flex aspect-[8.5/11] w-full items-center justify-center bg-background ${flush ? "sticky top-0 max-h-[80dvh]" : "rounded-lg"}`}>
      <NoteLoader label="Getting the songsheet ready" />
    </div>
  );
}

/** Fetches a songsheet PDF (`src`, see PdfViewerDialog) into a blob: URL, let go when `src` changes. */
function usePdfFile(src: string, title: string, fileName?: string) {
  const [file, setFile] = useState<{ url: string; name: string; blob: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forSrc, setForSrc] = useState(src);
  if (forSrc !== src) {
    setForSrc(src);
    setFile(null);
    setError(null);
  }

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    fetch(src)
      .then(async (res) => {
        if (!res.ok) {
          const json = await res.json().catch(() => null);
          throw new Error(json?.error ?? "The songsheet couldn't be loaded.");
        }
        const header = res.headers.get("x-file-name");
        const raw = await res.blob();
        if (cancelled) return;
        const blob = raw.type ? raw : new Blob([raw], { type: "application/pdf" });
        url = URL.createObjectURL(blob);
        setFile({ url, name: header ? decodeURIComponent(header) : (fileName ?? `${title}.pdf`), blob });
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, title, fileName]);
  return { file, error };
}

/** NoteLoader is its own status region, so it isn't wrapped in Status. */
function Loading() {
  return (
    <div className="flex flex-1 items-center justify-center bg-background p-6">
      <NoteLoader label="Getting the songsheet ready" />
    </div>
  );
}

function Status({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center bg-background p-6 text-center text-sm text-muted" role="status">
      {children}
    </div>
  );
}

/** Loads pdf.js (only when a sheet is opened) with the worker it needs. Legacy build: older phones. */
async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  }
  // One worker for every sheet: starting one takes longer than drawing a sheet.
  if (!worker || worker.destroyed) worker = new pdfjs.PDFWorker();
  return { pdfjs, worker };
}
let worker: PDFWorker | null = null;

/** Gets pdf.js ready before there's a sheet to draw. */
export function warmUpPdf() {
  loadPdfjs().catch(() => {}); // drawing a sheet tries again, and says so if it can't
}

/** Every page of the PDF, stacked and fitted to the popup's width; redrawn when that width changes. */
function PdfPages({
  data,
  title,
  inline = false,
  flush = false,
  zoom = 1,
  onOpen,
  overlay,
}: {
  data: Blob;
  title: string;
  inline?: boolean;
  flush?: boolean;
  zoom?: number;
  onOpen?: () => void;
  overlay?: (page: number) => React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | null = null;
    (async () => {
      const { pdfjs, worker } = await loadPdfjs();
      const bytes = new Uint8Array(await data.arrayBuffer());
      if (cancelled) return;
      // Only fetched for a PDF that leans on fonts it doesn't carry (ours embed theirs).
      const assets = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}`;
      const task = pdfjs.getDocument({ data: bytes, worker, cMapUrl: `${assets}/cmaps/`, standardFontDataUrl: `${assets}/standard_fonts/` });
      destroy = () => void task.destroy();
      const loaded = await task.promise;
      const margins = await Promise.all(Array.from({ length: loaded.numPages }, (_, i) => pageMargins(loaded, i + 1)));
      if (cancelled) return;
      setCrops(sheetCrops(margins));
      setDoc(loaded);
      setError(null);
    })().catch((e) => {
      if (cancelled) return;
      console.error("PDF viewer:", e);
      setError("The songsheet couldn't be shown here. Use the download button to open it.");
    });
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [data]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [doc]);

  if (error) return inline ? <p className="rounded-lg bg-background p-4 text-sm text-muted">{error}</p> : <Status>{error}</Status>;
  if (!doc) return inline ? <InlineLoading flush={flush} /> : <Loading />;
  if (inline) {
    return (
      <div ref={box} className={flush ? "divide-y divide-border" : "space-y-3"}>
        {width > 0 &&
          Array.from({ length: doc.numPages }, (_, i) => {
            const page = <PdfPage doc={doc} n={i + 1} width={width} crop={crops[i] ?? NO_CROP} label={`${title} songsheet, page ${i + 1} of ${doc.numPages}`} zoom={zoom} framed={!flush} flush={flush} />;
            return onOpen ? (
              <button key={i} type="button" onClick={onOpen} className="block w-full cursor-zoom-in" aria-label={`Open ${title} songsheet full size`}>
                {page}
              </button>
            ) : (
              <div key={i} data-pdf-page={i} className={overlay ? "relative" : undefined}>
                {page}
                {overlay?.(i)}
              </div>
            );
          })}
      </div>
    );
  }
  return (
    <div className="flex-1 overflow-y-auto bg-background p-2 sm:p-4">
      <div ref={box} className="mx-auto space-y-2 sm:space-y-4">
        {width > 0 &&
          Array.from({ length: doc.numPages }, (_, i) => (
            <PdfPage key={i} doc={doc} n={i + 1} width={width} crop={crops[i] ?? NO_CROP} label={`${title}, page ${i + 1} of ${doc.numPages}`} />
          ))}
      </div>
    </div>
  );
}

/** A page's white margins, from a small throwaway render. Null if blank or it can't be drawn. */
async function pageMargins(doc: PDFDocumentProxy, n: number): Promise<Margins | null> {
  try {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 400 / base.width });
    const c = document.createElement("canvas");
    c.width = Math.floor(viewport.width);
    c.height = Math.floor(viewport.height);
    await page.render({ canvas: c, viewport }).promise;
    return marginsOf(c);
  } catch {
    return null;
  }
}

/** Larger canvases than this run phones (iOS especially) out of canvas memory. */
const MAX_PIXELS = 12_000_000;

function PdfPage({ doc, n, width, crop, label, zoom = 1, framed = false, flush = false }: { doc: PDFDocumentProxy; n: number; width: number; crop: Crop; label: string; zoom?: number; framed?: boolean; flush?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);
  const [ratio, setRatio] = useState<number | null>(null);
  // Only pages on screen are drawn finer when zoomed: all of them would run phones out of memory.
  const [onScreen, setOnScreen] = useState(false);
  const zoomed = zoom > 1;
  useEffect(() => {
    if (!zoomed || !canvas.current) return;
    const observer = new IntersectionObserver((entries) => setOnScreen(entries[entries.length - 1]!.isIntersecting));
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, [zoomed]);
  const detail = onScreen ? zoom : 1;

  useEffect(() => {
    let task: RenderTask | null = null;
    let cancelled = false;
    (async () => {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      if (cancelled || !canvas.current) return;
      // Only the cropped part of the page is drawn, fitted to the width.
      const shownW = base.width * crop.w;
      const shownH = base.height * crop.h;
      setRatio(shownW / shownH);
      const fit = width / shownW;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const scale = fit * Math.min(dpr * detail, Math.sqrt(MAX_PIXELS / (shownW * fit * shownH * fit)));
      const viewport = page.getViewport({ scale, offsetX: -crop.x * base.width * scale, offsetY: -crop.y * base.height * scale });
      // Redrawn off screen and then swapped in, so the page doesn't blink white.
      const shown = canvas.current;
      const el = drawn.current ? document.createElement("canvas") : shown;
      el.width = Math.floor(shownW * scale);
      el.height = Math.floor(shownH * scale);
      task = page.render({ canvas: el, viewport });
      try {
        await task.promise;
        if (cancelled) return;
        if (el !== shown) {
          shown.width = el.width;
          shown.height = el.height;
          shown.getContext("2d")?.drawImage(el, 0, 0);
        }
        drawn.current = true;
      } finally {
        if (el !== shown) el.width = el.height = 0;
      }
    })().catch((e) => {
      if (!cancelled && (e as { name?: string })?.name !== "RenderingCancelledException") console.error(`PDF viewer, page ${n}:`, e);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, n, width, crop, detail]);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={label}
      style={{ aspectRatio: ratio ?? 1 / Math.SQRT2 }}
      // framed: inline, bordered like a song bank songsheet's preview pages.
      className={`block h-auto w-full bg-white ${flush ? "" : framed ? "rounded-lg border border-border shadow-sm" : "rounded-sm shadow-sm"}`}
    />
  );
}

export function DownloadIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
    </svg>
  );
}

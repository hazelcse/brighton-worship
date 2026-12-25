"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useCloseOnLeave } from "@/lib/use-close-on-leave";
import { useMenu } from "@/lib/use-menu";

/**
 * Song page: Details and the scanner's card, each in a popup opened from the ⋮ (phones and tablets
 * since 25 Dec 2026, every screen since 26 Dec, owner's request), so the page is just the songsheet.
 */
export function SongPanel({
  id,
  title,
  editing = false,
  children,
}: {
  /** Unique per song: pages left behind stay in the document, hidden. */
  id: string;
  title: string;
  /** It holds the open edit form (?edit=1): opens by itself, and closing it drops the edits. */
  editing?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  useCloseOnLeave(ref);

  useEffect(() => {
    if (editing && !ref.current?.open) ref.current?.showModal();
  }, [editing]);

  // Only when the person closes it, not on every close event: leaving the page closes it too.
  const stopEditing = () => {
    if (editing) router.replace(pathname, { scroll: false });
  };

  return (
    <dialog
      ref={ref}
      id={id}
      aria-label={title}
      // A file picker inside also sends "cancel" up here.
      onCancel={(e) => e.target === e.currentTarget && stopEditing()}
      // A stray tap outside mustn't lose edits.
      onClick={(e) => e.target === ref.current && !editing && ref.current?.close()}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-surface py-2 pl-4 pr-2 sm:pl-5">
        <h2 className="text-base font-semibold">{title}</h2>
        <button
          type="button"
          aria-label="Close"
          onClick={() => {
            ref.current?.close();
            stopEditing();
          }}
          className="rounded-full p-2 text-muted hover:bg-background"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** The ⋮: a menu whose options each open a popup (a <dialog>, by its id). danger: in red. */
export function SongMoreMenu({ options }: { options: { label: string; panelId: string; danger?: boolean }[] }) {
  const { open, setOpen, ref } = useMenu();

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="More options"
        title="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex size-9 items-center justify-center rounded-lg text-foreground lg:text-muted lg:hover:text-foreground"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-2 w-44 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg">
          {options.map((o) => (
            <button
              key={o.panelId}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                const panel = document.getElementById(o.panelId);
                if (panel instanceof HTMLDialogElement && !panel.open) panel.showModal();
              }}
              className={`flex w-full items-center px-4 py-2.5 text-left text-sm hover:bg-background ${o.danger ? "text-danger" : ""}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

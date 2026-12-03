"use client";

import { useState, useTransition } from "react";
import { createPersonalSession } from "@/app/(app)/sessions/personal-actions";
import { PlusIcon } from "@/components/nav-icons";

/**
 * The Sessions page's +: makes a blank personal session and opens it. From 640px beside the title;
 * on phones a round button at the bottom right, above the bottom bar (like the Roster page's).
 */
export function NewSessionButton() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const create = () =>
    start(async () => {
      setError(null);
      try {
        // Comes back only if they have as many as they can (else it opens the new one).
        const res = await createPersonalSession();
        if (res) alert(res.message);
      } catch (e) {
        // redirect() throws to navigate; only real errors land here with a message.
        if (e instanceof Error && !e.message.includes("NEXT_REDIRECT")) setError("Couldn't make a session. Try again.");
      }
    });
  const shared = { type: "button" as const, disabled: pending, "aria-busy": pending, "aria-label": "New session", title: "New session", onClick: create };
  return (
    <>
      <button {...shared} className="inline-flex size-9 items-center justify-center rounded-lg hover:text-accent disabled:opacity-60 max-sm:hidden">
        <PlusIcon />
      </button>
      <button
        {...shared}
        className="fixed bottom-[calc(1.25rem+var(--bottom-nav))] right-5 z-30 flex size-14 items-center justify-center rounded-full bg-ink text-ink-foreground shadow-lg hover:bg-ink/90 disabled:opacity-60 sm:hidden"
      >
        <PlusIcon />
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </>
  );
}

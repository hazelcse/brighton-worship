"use client";

import { useId, useMemo, useRef, useState } from "react";

export type Person = { id: string; name: string };

/**
 * How well a name matches what was typed, best first: the name starts with it (0), a later word in
 * it does (1), it's somewhere inside (2), or no match (-1). So "max" puts Maxine before Emax.
 */
export function matchRank(name: string, query: string): number {
  const n = name.toLowerCase();
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  if (n.startsWith(q)) return 0;
  if (n.split(/[\s\-']+/).some((w) => w.startsWith(q))) return 1;
  return n.includes(q) ? 2 : -1;
}

/**
 * A lead's "who is this absence for" box: "Me" first, then everyone on their team A–Z. Type to
 * search; the closest matches come first.
 */
export function PersonPicker({
  me,
  people,
  value,
  onChange,
  className = "",
}: {
  /** The viewer: shown as "Me", and also found by their own name. */
  me: Person;
  people: Person[];
  /** The chosen person's id. */
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null); // null: not typing, the box shows the chosen name
  const [active, setActive] = useState(0);

  const labelOf = (id: string) => (id === me.id ? "Me" : (people.find((p) => p.id === id)?.name ?? ""));

  const options = useMemo(() => {
    const q = query ?? "";
    // "Me" stays at the top whenever it matches: by "me" or by their own name.
    const meRank = Math.min(...[matchRank("Me", q), matchRank(me.name, q)].map((r) => (r === -1 ? Infinity : r)));
    const others = people
      .map((p) => ({ p, rank: matchRank(p.name, q) }))
      .filter((o) => o.rank !== -1)
      .sort((a, b) => a.rank - b.rank || a.p.name.localeCompare(b.p.name, undefined, { sensitivity: "base" }))
      .map((o) => ({ id: o.p.id, label: o.p.name }));
    return [...(meRank !== Infinity ? [{ id: me.id, label: "Me" }] : []), ...others];
  }, [query, people, me]);

  function choose(id: string) {
    onChange(id);
    setQuery(null);
    setOpen(false);
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Search names"
        value={query ?? labelOf(value)}
        onFocus={(e) => {
          e.target.select();
          setOpen(true);
          setActive(0);
        }}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        // Leaving it without picking: back to who was chosen.
        onBlur={() => {
          setQuery(null);
          setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, options.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            // Picks the highlighted name; never sends the form.
            if (open) {
              e.preventDefault();
              if (options[active]) choose(options[active].id);
            }
          } else if (e.key === "Escape" && open) {
            // Closes the list, not the popup.
            e.preventDefault();
            e.stopPropagation();
            setQuery(null);
            setOpen(false);
          }
        }}
        className={`${className} pr-9`}
      />
      <svg
        aria-hidden
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-border bg-surface py-1 shadow-lg"
        >
          {options.map((o, i) => (
            <li
              key={o.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.id === value}
              // mousedown, so the box doesn't lose focus (and close the list) first.
              onMouseDown={(e) => {
                e.preventDefault();
                choose(o.id);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${i === active ? "bg-background" : ""}`}
            >
              <span className="truncate">{o.label}</span>
              {o.id === value && <span aria-hidden className="text-accent">✓</span>}
            </li>
          ))}
          {!options.length && <li className="px-3 py-2 text-sm text-muted">No one by that name</li>}
        </ul>
      )}
    </div>
  );
}

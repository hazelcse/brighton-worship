"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ElementButton, PartsMenuBody, groupElements, useEnterToAdd, usePortalTarget } from "@/components/sessions/sequence-builder";
import { PART_ROLES, SUGGESTED_ELEMENTS, copySteps, looseParts, newId, partInfo, partTint, type SeqStep } from "@/lib/session-plan";

/**
 * A song's sequence as plain text, typed like any text (no box around it):
 * "|| Intro | Verse x2 | Chorus ||". Clicking an element pill types it in at the cursor with its
 * bar. The text is turned into steps as it's typed, so the simplified view, the copied email and
 * Show changes read it as before.
 *
 * This replaces the step-by-step SequenceBuilder for now. That builder (with its instrument linker
 * and tag adder) is kept in sequence-builder.tsx, unused, to bring back later.
 *
 * Instruments: select part of the sequence (drag with the mouse, or a phone's selection handles) and
 * the "Bring out" list opens under it, for every element the selection touches. Linked elements are
 * tinted in their first instrument's colour behind the text (a copy of the text drawn underneath the
 * box), and listed under it. Typing keeps an element's instruments while it keeps its name and place.
 */

// Small pills, as in the builder: the presets. `large` (presentation mode): the size of the text around
// them, i.e. the text size chosen for viewing, instead of 11-12px.
const pillSize = (large?: boolean) => (large ? "px-[0.75em] py-[0.15em] text-[1em]" : "px-2.5 py-0.5 text-[11px]");
const smallBtn = (large?: boolean) => `rounded-full border border-border ${pillSize(large)} font-medium hover:border-accent hover:text-accent disabled:opacity-40`;
const ownInput = (large?: boolean) =>
  `${large ? "h-[1.9em] w-[9em] px-[0.75em] text-[1em]" : "h-7 w-32 px-3 text-xs"} rounded-full border border-border bg-surface outline-none focus:border-accent focus:ring-2 focus:ring-accent/20`;

/** Split at bars, but not at a "|" inside a <note>. */
function splitBars(text: string): string[] {
  const out: string[] = [];
  let note = false;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "<") note = true;
    else if (c === ">") note = false;
    else if (c === "|" && !note) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  out.push(text.slice(from));
  return out;
}

/**
 * Where each step's text is in the box, in the same order parseSequence makes the steps (leaving out
 * the note before the first bar): [start, end) of the trimmed segment.
 */
function stepRanges(text: string): [number, number][] {
  const cuts: number[] = [-1];
  let note = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "<") note = true;
    else if (c === ">") note = false;
    else if (c === "|" && !note) cuts.push(i);
  }
  cuts.push(text.length);
  const out: [number, number][] = [];
  // Like parseSequence: with bars, what's before the first is the note, not a step.
  for (let k = cuts.length > 2 ? 1 : 0; k < cuts.length - 1; k++) {
    let a = cuts[k] + 1;
    let b = cuts[k + 1];
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /\s/.test(text[b - 1])) b--;
    if (b > a) out.push([a, b]);
  }
  return out;
}

/** "Verse 1 x2 (High, Half)" → name, repeat, tags. Longer than an element name, or with a <note>: free text. */
function stepFrom(seg: string, prev: SeqStep | undefined): SeqStep {
  const m = /^(.*?)(?:\s+x(\d+))?(?:\s*\(([^()]*)\))?$/i.exec(seg);
  const name = (m?.[1] ?? seg).trim();
  if (!m || !name || name.length > 40 || seg.includes("<")) return { id: newId(), name: seg.slice(0, 160), repeat: 1, tags: [], parts: [], free: true };
  const repeat = Math.min(20, Math.max(1, Number(m[2] ?? 1)));
  const tags = m[3] ? m[3].split(",").map((t) => t.trim()).filter(Boolean).slice(0, 8) : [];
  // Same element in the same place as before: keep its id and linked instruments.
  const same = prev && !prev.free && prev.name === name ? prev : undefined;
  return { id: same?.id ?? newId(), name, repeat, tags, parts: same?.parts ?? [] };
}

/** The text → steps. Text before the first bar is a loose note; everything after it is steps. */
export function parseSequence(text: string, prev: SeqStep[] = []): SeqStep[] {
  const pieces = splitBars(text);
  const body = prev.filter((s) => !s.loose);
  const segs = (pieces.length === 1 ? pieces : pieces.slice(1)).map((p) => p.trim()).filter(Boolean);
  // What each piece was before: matched by name from the start, then from the end, so an element added
  // (or taken out) in the middle leaves the ids and instruments of those after it alone.
  const fresh = segs.map((seg) => stepFrom(seg, undefined));
  const most = Math.min(fresh.length, body.length);
  let start = 0;
  while (start < most && fresh[start].name === body[start].name) start++;
  let end = 0;
  while (end < most - start && fresh[fresh.length - 1 - end].name === body[body.length - 1 - end].name) end++;
  const was = (i: number) => (i >= fresh.length - end ? body[i - fresh.length + body.length] : i < body.length - end ? body[i] : undefined);
  const steps = segs.map((seg, i) => stepFrom(seg, was(i)));
  const head = pieces.length > 1 ? pieces[0].trim() : "";
  return head ? [{ id: newId(), name: head.slice(0, 160), repeat: 1, tags: [], parts: [], free: true, loose: "start" }, ...steps] : steps;
}

/** One step as it's typed. */
function stepText(s: SeqStep): string {
  if (s.free) return s.name;
  const core = `${s.name}${s.repeat > 1 ? ` x${s.repeat}` : ""}${s.tags.length ? ` (${s.tags.join(", ")})` : ""}`;
  return [s.before, core, s.comment].filter(Boolean).join(" ");
}

/** Steps → the text: "note || Intro | Verse x2 || note". */
export function formatSequence(steps: SeqStep[]): string {
  const { head, body, tail } = looseParts(steps);
  const bars = body.length ? `|| ${body.map(stepText).join(" | ")} ||` : "";
  return [head?.name, bars, tail?.name].filter(Boolean).join(" ");
}

/**
 * Type an element in at the cursor: "|| Intro |" to start, "Verse |" after a bar, " | Verse |"
 * after text (using the bar already there, if there is one). Inside an element, it goes after it.
 * Straight after the same element it counts up instead: "Verse x2 |".
 */
export function typeElement(text: string, cursor: number, name: string): { text: string; at: number } {
  let at = stepRanges(text).find(([a, b]) => a < cursor && cursor < b)?.[1] ?? cursor;
  // Between the two bars of a "||": inside the sequence.
  if (text[at - 1] === "|" && text[at] === "|") at += text.slice(0, at - 1).trim() ? -1 : 1;
  const before = text.slice(0, at).trimEnd();
  let after = text.slice(at);
  let head: string;
  if (!before) {
    head = `|| ${name} |`;
    // In front of everything: these are the opening bars now.
    after = after.trimStart().replace(/^\|+/, "");
  } else {
    const bar = before.endsWith("|");
    /** The bar after the cursor, if that's what's next: it closes the new element. */
    const next = /^\s*(\|+)/.exec(after);
    const sofar = bar ? before.slice(0, -1) : before;
    const start = sofar.lastIndexOf("|");
    const m = /^(.*?)(?:\s+x(\d+))?$/i.exec(sofar.slice(start + 1).trim());
    head =
      (bar || next) && start >= 0 && m && m[1].trim() === name
        ? `${sofar.slice(0, start + 1)} ${name} x${Number(m[2] ?? 1) + 1}`
        : `${before}${bar ? " " : " | "}${name}`;
    if (next?.[1].length === 2 && at + next[0].length >= text.trimEnd().length) {
      // The closing bars: the cursor stays inside them.
      return { text: `${head} ||${after.slice(next[0].length)}`, at: head.length };
    }
    if (next) after = after.slice(next[0].length);
    head += " |";
  }
  if (after && !/^\s/.test(after)) after = ` ${after}`;
  return { text: head + after, at: head.length };
}

/**
 * The box's text style, shared with the copy drawn underneath it so the two line up exactly. `large`:
 * presentation mode, at the size and line height of the text around it (the text size chosen for viewing).
 */
const textStyle = (large?: boolean) => (large ? "p-0 text-[1em] leading-[inherit]" : "p-0 text-xs leading-6");

/** The text cut at each element, the linked ones as tinted spans (data-seg: the element's place). */
function mirrorPieces(text: string, ranges: [number, number][], body: SeqStep[]) {
  const out: ReactNode[] = [];
  let at = 0;
  ranges.forEach(([a, b], i) => {
    const parts = body[i]?.parts ?? [];
    const color = parts.length ? partInfo(parts[0])?.color : undefined;
    if (a > at) out.push(text.slice(at, a));
    out.push(
      <span key={i} data-seg={i} className="rounded-sm" style={color ? { background: partTint(color), boxShadow: `inset 0 -2px 0 ${color}` } : undefined}>
        {text.slice(a, b)}
      </span>,
    );
    at = b;
  });
  // A trailing character keeps a last empty line the same height as the box's.
  out.push(text.slice(at) + "\u200b");
  return out;
}

export function SequenceText({
  steps,
  onChange,
  scanned,
  presets,
  custom,
  onCustom,
  large,
}: {
  steps: SeqStep[];
  onChange: (steps: SeqStep[]) => void;
  /** Sections the scanner found on the songsheet. */
  scanned: string[];
  /** Ready-made sequences to start from, e.g. the song's standard sequence. An empty one shows disabled. */
  presets: { label: string; steps: SeqStep[] }[];
  /** Elements added for this song in this session. */
  custom: string[];
  onCustom: (elements: string[]) => void;
  /** Presentation mode: the typed text and the pills at the text size chosen for viewing (they take the size of the text around them). */
  large?: boolean;
}) {
  const textCls = textStyle(large);
  const [text, setText] = useState(() => formatSequence(steps));
  // The steps this box last sent up (or was given): anything else arriving (another song's, a
  // reload) rewrites the text; its own come back unchanged and leave the typing alone.
  const [known, setKnown] = useState(steps);
  if (steps !== known) {
    setKnown(steps);
    setText(formatSequence(steps));
  }
  const area = useRef<HTMLTextAreaElement>(null);
  const portalTarget = usePortalTarget();
  const caretTo = useRef<number | null>(null);
  /** The box has been clicked into, so its cursor is somewhere they put it. */
  const used = useRef(false);

  // ---- instruments for a selection -------------------------------------------
  const body = steps.filter((st) => !st.loose);
  const ranges = stepRanges(text);
  const mirror = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  /** The dimmed backdrop around the list when it's a popup in the middle of the screen. */
  const overlay = useRef<HTMLDivElement>(null);
  /**
   * The selected elements (their places in `body`) and where the list sits on screen. `centered`: a
   * finger's selection in presentation mode: a popup in the middle of the screen, closed by tapping
   * outside it.
   */
  const [picking, setPicking] = useState<{ idx: number[]; left: number; top: number; centered?: boolean } | null>(null);
  const settle = useRef<number | null>(null);
  /** The last press on the box was a finger (or pen), not a mouse. */
  const touch = useRef(false);
  const readSelection = () => {
    const el = area.current;
    if (!el) return;
    const a = el.selectionStart;
    const b = el.selectionEnd;
    if (b <= a) return setPicking(null);
    // Every element the selection touches; free text and notes can't take instruments.
    const idx = ranges.flatMap(([s0, e0], i) => (s0 < b && e0 > a && body[i] && !body[i].free ? [i] : []));
    if (!idx.length) return setPicking(null);
    if (large && touch.current) return setPicking({ idx, left: 0, top: 0, centered: true });
    // Under the selected elements (their copies in the text drawn underneath give the spot): from the
    // first one's top to the last one's bottom.
    const spanAt = (i: number) => mirror.current?.querySelector<HTMLElement>(`[data-seg="${i}"]`);
    const first = (spanAt(idx[0]) ?? el).getBoundingClientRect();
    const last = (spanAt(idx[idx.length - 1]) ?? el).getBoundingClientRect();
    const width = 224;
    const height = 36 + PART_ROLES.length * 34 + 45;
    // Touch: well clear of the selection's handles (they hang under the text) and the phone's own
    // copy / paste bar (over it), so the handles can still be dragged to stretch the selection.
    const gapBelow = touch.current ? 40 : 6;
    const gapAbove = touch.current ? 56 : 6;
    const below = last.bottom + gapBelow;
    const top = below + height > window.innerHeight && first.top - gapAbove - height > 0 ? first.top - gapAbove - height : below;
    setPicking({ idx, left: Math.max(8, Math.min(first.left, window.innerWidth - width - 8)), top });
  };
  // A selection settles before the list opens (a drag or the phone's handles are still moving it).
  // On a phone the list gets out of the way while the handles move, and comes back once they stop,
  // so a word picked by holding can be stretched over more of the sequence.
  const onSelectionMoved = () => {
    if (settle.current) window.clearTimeout(settle.current);
    if (touch.current) setPicking(null);
    settle.current = window.setTimeout(readSelection, touch.current ? 600 : 350);
  };
  useEffect(() => () => void (settle.current && window.clearTimeout(settle.current)), []);
  useEffect(() => {
    if (!picking) return;
    // The popup's backdrop closes it on its own tap (a click), so the tap doesn't land on what's under it.
    const close = (e: PointerEvent) => !(picking.centered ? overlay : menu).current?.contains(e.target as Node) && setPicking(null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPicking(null);
    // (Not the popup: it doesn't depend on where the text is, and the phone's keyboard going away resizes the window.)
    const away = () => !picking.centered && setPicking(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", away);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("resize", away);
    };
  }, [picking]);
  // Ticked: every selected element has it.
  const chosen = picking ? PART_ROLES.map((x) => x.role).filter((role) => picking.idx.every((i) => body[i]?.parts?.includes(role))) : [];
  const setParts = (fn: (parts: string[]) => string[]) => {
    if (!picking) return;
    const ids = new Set(picking.idx.map((i) => body[i]?.id));
    const next = steps.map((st) => (ids.has(st.id) ? { ...st, parts: PART_ROLES.map((x) => x.role).filter((r) => fn(st.parts ?? []).includes(r)) } : st));
    setKnown(next);
    onChange(next);
  };
  const toggleRole = (role: string) => setParts((parts) => (chosen.includes(role) ? parts.filter((r) => r !== role) : [...parts, role]));

  // Grows with what's typed (no scroll bar), and puts the cursor back after an element is typed in.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
    if (caretTo.current !== null) {
      el.focus();
      el.setSelectionRange(caretTo.current, caretTo.current);
      caretTo.current = null;
    }
  }, [text]);

  const update = (next: string) => {
    setText(next);
    const parsed = parseSequence(next, steps);
    setKnown(parsed);
    onChange(parsed);
  };

  const add = (name: string) => {
    const el = area.current;
    // Where the cursor is, or was: clicking a pill can take the focus off the box (Safari, the "Verse ▾"
    // lists, naming your own). Not clicked into yet: at the end.
    const at = el && used.current ? Math.min(el.selectionStart, text.length) : text.length;
    const r = typeElement(text, at, name);
    caretTo.current = r.at;
    update(r.text);
  };

  const [ownElement, setOwnElement] = useState("");
  /** The + pill after the elements has turned into a box for naming your own element. */
  const [naming, setNaming] = useState(false);
  const palette = [...new Set([...scanned, ...custom, ...SUGGESTED_ELEMENTS])];
  function addOwn() {
    const name = ownElement.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!name) return;
    const known = palette.find((p) => p.toLowerCase() === name.toLowerCase());
    if (!known) onCustom([...custom, name]);
    add(known ?? name);
    setOwnElement("");
    setNaming(false);
  }
  const elementEnter = useEnterToAdd(addOwn);

  return (
    <div className="space-y-3">
      {/* No box: the sequence reads as if written straight onto the song's card. One line of text
          that wraps; Enter doesn't start a new line. */}
      <div className="relative">
        {/* The same text, drawn underneath and invisible, with linked elements tinted (a textarea
            can't colour its own words). Same font, size and wrapping, so the tints sit under them. */}
        <div ref={mirror} aria-hidden className={`${textCls} pointer-events-none absolute inset-0 whitespace-pre-wrap text-transparent [overflow-wrap:break-word]`}>
          {mirrorPieces(text, ranges, body)}
        </div>
        <textarea
          ref={area}
          value={text}
          rows={1}
          onChange={(e) => update(e.target.value.replace(/\s*\n\s*/g, " "))}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          onSelect={onSelectionMoved}
          onFocus={() => {
            used.current = true;
          }}
          onPointerDown={(e) => {
            touch.current = e.pointerType !== "mouse";
          }}
          placeholder="|| Intro | Verse | Chorus | ..."
          aria-label="Sequence. Select part of it to link instruments."
          spellCheck={false}
          enterKeyHint="done"
          className={`${textCls} relative block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted/70`}
        />
      </div>
      {/* What's linked, as the instrument pills (the tints alone don't say which). */}
      {body.some((st) => st.parts?.length) && (
        <ul className={`flex flex-wrap gap-x-3 gap-y-1 ${large ? "text-[0.85em]" : "text-[11px]"}`}>
          {body.map((st, i) =>
            st.parts?.length ? (
              <li key={st.id + i} className="flex items-center gap-1">
                <span className="text-muted">{st.name}:</span>
                {st.parts.map((role) => {
                  const info = partInfo(role);
                  return info ? (
                    <span key={role} className="rounded-full px-1.5 font-medium" style={{ color: info.color, background: partTint(info.color) }}>
                      {info.label}
                    </span>
                  ) : null;
                })}
              </li>
            ) : null,
          )}
        </ul>
      )}
      {picking?.centered &&
        createPortal(
          <div
            ref={overlay}
            data-seq-popover=""
            onClick={(e) => e.target === e.currentTarget && setPicking(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6"
          >
            <div ref={menu} role="dialog" aria-label="Instruments to bring out in the selected part" className="w-full max-w-64 overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
              <PartsMenuBody selected={chosen} onToggle={toggleRole} onClear={() => setParts(() => [])} />
            </div>
          </div>,
          portalTarget ?? document.body,
        )}
      {picking &&
        !picking.centered &&
        createPortal(
          <div
            ref={menu}
            data-seq-popover=""
            role="group"
            aria-label="Instruments to bring out in the selected part"
            style={{ left: picking.left, top: picking.top }}
            className="fixed z-50 w-56 overflow-hidden rounded-xl border border-border bg-surface shadow-xl"
          >
            <PartsMenuBody selected={chosen} onToggle={toggleRole} onClear={() => setParts(() => [])} />
          </div>,
          portalTarget ?? document.body,
        )}

      <div className="space-y-3.5">
        <div className="flex flex-wrap gap-1.5">
          {/* Grouped by kind (Verse, Verse 1, Verse 2 → one "Verse ▾"); a lone element adds straight away. */}
          {groupElements(palette).map((g) => (
            <ElementButton key={g.label + g.members[0]} label={g.label} members={g.members} scanned={scanned} onAdd={add} fit={large} />
          ))}
          {/* Last: a + pill that opens into a small box for your own element (Enter adds it, Esc or
              leaving it empty closes it). */}
          {naming ? (
            <span className="inline-flex items-center">
              {elementEnter.form}
              <input
                autoFocus
                value={ownElement}
                onChange={(e) => setOwnElement(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setOwnElement("");
                    setNaming(false);
                  }
                }}
                onBlur={() => !ownElement.trim() && setNaming(false)}
                placeholder="Own element"
                aria-label="Name your own element, then Enter"
                form={elementEnter.formId}
                enterKeyHint="done"
                className={ownInput(large)}
              />
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setNaming(true)}
              aria-label="Add your own element"
              title="Add your own element"
              className={`rounded-full border border-dashed border-border ${large ? pillSize(true) : "px-2.5 py-0.5 text-xs"} font-medium text-muted hover:border-accent hover:text-accent`}
            >
              +
            </button>
          )}
        </div>
        {/* The presets (no Clear: select the text and delete it). */}
        {presets.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={!p.steps.length}
                title={p.steps.length ? formatSequence(p.steps) : "Nothing to use yet"}
                onClick={() => {
                  const next = copySteps(p.steps);
                  setKnown(next);
                  setText(formatSequence(next));
                  onChange(next);
                }}
                className={smallBtn(large)}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

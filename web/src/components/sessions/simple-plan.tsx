"use client";

import { Fragment } from "react";
import { FreeText, SlantWords } from "@/components/sessions/slant";
import { NotesText } from "@/components/sessions/notes-text";
import { SectionSongsheets, type SessionSheet } from "@/components/sessions/plan-editor";
import { isLongComment, keyLabel, withSecondariesJoined, looseParts, partInfo, partInk, partsPill, partsPlayedBy, partTint, type PlanItem, type PlanSection, type SeqStep } from "@/lib/session-plan";
import { label, lines } from "@/lib/seq-lines";

/** Comments: Gmail's grey, as in the copied email (slanted rather than italic, see FONTS.md). */
// Dark mode: Gmail's grey is unreadable on the dark card, so comments use the dark muted grey.
const NOTE = "text-[#666666] dark:text-[#a39d94]";

/**
 * One line of a sequence: || Intro x2 | V1 | C |, with the viewer's instrument picked out. Each step
 * keeps its closing bar with it, so a line that wraps on a narrow screen still ends in |. A comment
 * sits beside its step; a step with a long one starts a line of its own (see lines), with no bar
 * after it, and the comment wraps onto the lines under it.
 */
function SeqLine({
  steps,
  first,
  last,
  highlight,
  head,
  tail,
  flow = false,
  pills = false,
}: {
  steps: SeqStep[];
  first: boolean;
  last: boolean;
  highlight: string | null;
  /** Loose text before the first bar / after the last (first and last lines only): a note, not a step. */
  head?: string;
  tail?: string;
  /** The whole sequence as one run of text: long comments stay inline too. */
  flow?: boolean;
  /** A pill after each step naming its instruments, and the viewer's own steps in their pill's colour. */
  pills?: boolean;
}) {
  const played = partsPlayedBy(highlight);
  // A step with a long comment is on a line of its own: "| Chorus" with no bar after it, then the
  // comment, wrapping (ending in || if it's the song's last step).
  const longComment = !flow && steps.length === 1 && isLongComment(steps[0].comment) ? steps[0].comment : null;
  return (
    <p className="break-words">
      {head && (
        <span className={NOTE}>
          <SlantWords text={head} />{" "}
        </span>
      )}
      {steps.map((s, i) => {
        // The viewer's own part if it's here, else another they play (keys also covers synth/pads).
        const featuredRole = played.find((r) => s.parts?.includes(r));
        const featured = featuredRole ? partInfo(featuredRole) : undefined;
        const pill = pills ? partsPill(s.parts) : null;
        const color = pill?.color ?? featured?.color;
        const name = (
          <>
            {/* Free text the same size as the elements; its <notes> grey and slanted like the other comments. */}
            {s.free ? <FreeText text={label(s)} noteClass={NOTE} /> : label(s)}
            {s.repeat > 1 && ` x${s.repeat}`}
            {s.tags.length > 0 && ` (${s.tags.join(", ")})`}
          </>
        );
        const closing = last && i === steps.length - 1 ? "||" : "|";
        return (
          <Fragment key={s.id}>
            {i > 0 && " "}
            {/* The step, its instruments and a short comment kept together on one line where they fit;
                one longer than the line (long tags, say) wraps inside itself rather than running past
                the screen. Free text (up to 160 characters) wraps like words. */}
            <span className={s.free || isLongComment(s.comment) ? undefined : "inline-block max-w-full"}>
              {i === 0 && (first ? "|| " : "| ")}
              {s.before && (
                <span className={NOTE}>
                  <SlantWords text={s.before} />{" "}
                </span>
              )}
              {featured && color ? (
                <span title={`${featured.label} featured here`} className="rounded px-1 py-px font-semibold" style={{ color: pills ? partInk(color) : color, background: partTint(color) }}>
                  {name}
                </span>
              ) : (
                name
              )}
              {pill && (
                <span className="ml-[0.35em] inline-block rounded-full px-[0.6em] align-[0.08em] text-[0.72em] font-medium leading-[1.5]" style={{ color: partInk(pill.color), background: partTint(pill.color) }}>
                  {pill.label}
                </span>
              )}
              {s.comment && !longComment && (
                <span className={NOTE}>
                  {" "}
                  <SlantWords text={s.comment} />
                </span>
              )}
              {!longComment && ` ${closing}`}
            </span>
          </Fragment>
        );
      })}
      {longComment && (
        <>
          {" "}
          <span className={NOTE}>
            <SlantWords text={longComment} />
          </span>
          {last ? " ||" : " |"}
        </>
      )}
      {tail && (
        <span className={NOTE}>
          {" "}
          <SlantWords text={tail} />
        </span>
      )}
    </p>
  );
}

/** A song's whole sequence, in lines; or (`flow`) run on, each line as full as the width allows. */
export function SequenceLines({ steps: all, highlight, flow = false, pills = false }: { steps: SeqStep[]; highlight: string | null; flow?: boolean; pills?: boolean }) {
  const { head, body: steps, tail } = looseParts(all);
  const ls = flow ? [steps] : lines(steps);
  return ls.map((l, i) => (
    <SeqLine
      key={l[0]?.id ?? i}
      steps={l}
      first={i === 0}
      last={i === ls.length - 1}
      highlight={highlight}
      head={i === 0 ? head?.name : undefined}
      tail={i === ls.length - 1 ? tail?.name : undefined}
      flow={flow}
      pills={pills}
    />
  ));
}

function SongBlock({ item, n, lead, highlight }: { item: PlanItem; n: number; lead: string | null; highlight: string | null }) {
  const key = keyLabel(item.key, item.transpose_to);
  const { body: steps } = looseParts(item.sequence ?? []);
  // The links set for this song in the session (as in the full view), under its title and above its sequence.
  const links = (item.links ?? []).filter((l) => l.url);
  return (
    <li>
      <p className="font-bold">
        {n}. {item.title || "Song to be chosen"}
        {key && ` (${key})`}
        {item.bpm && ` - ${item.bpm}bpm`}
        {lead && ` [${lead}]`}
      </p>
      {links.length > 0 && (
        // "Live version: https://…", one per line. A link with no name is just its address.
        <ul className="pl-3">
          {links.map((l, i) => (
            <li key={i}>
              {l.label && `${l.label}: `}
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="break-all text-[#1155cc] underline dark:text-[#8ab4f8]">
                {l.url}
              </a>
            </li>
          ))}
        </ul>
      )}
      {/* A little room (8px) between the sequence and the links above it and the notes under it. */}
      {steps.length > 0 && (
        <div className={`pl-3 ${links.length ? "mt-2" : ""}`}>
          <SequenceLines steps={item.sequence ?? []} highlight={highlight} />
        </div>
      )}
      {/* The song's notes under its sequence: a bold "Notes:", then the notes on the lines under it, as
          written ("• " lines as a dot list), the elements' size. */}
      {item.notes.trim() && (
        <div className={`pl-3 ${steps.length ? "mt-2" : ""}`}>
          <p className="font-bold">Notes:</p>
          <NotesText notes={item.notes} />
        </div>
      )}
    </li>
  );
}

/**
 * Laid out like the copied email in Gmail (see plan-text), but in the app's font, Spline Sans Mono (14px, a touch bigger than Gmail's 13px Normal; #222),
 * section names bold and underlined, song lines bold, links / sequence / notes indented 12px, a
 * blank line's space between blocks. The whole set as one block of text, like a printed run sheet: each section's songs numbered,
 * with key, tempo and lead, and the sequence written out with short names (V1, C).
 * Transitions sit in their place between the songs, unnumbered, as in the full view.
 */
export function SimplePlan({
  plan,
  leadName,
  highlight,
  sheetsFor = null,
  sheetKeys = {},
  onOpenSheet,
}: {
  plan: PlanSection[];
  leadName: (id: string | null) => string | null;
  highlight: string | null;
  /** Once the plan's published: the session's id, for every song's songsheet at the bottom (as in the full view). */
  sheetsFor?: string | null;
  sheetKeys?: Record<string, string[]>;
  /** Open a songsheet in the right-hand panel instead of a popup. */
  onOpenSheet?: (sheet: SessionSheet) => void;
}) {
  // A secondary song is in its song's title line: "1. Hosanna (E) + Worthy of It All (G)".
  const sections = withSecondariesJoined(plan).filter((s) => s.items.length > 0);
  if (!sections.length) return <p className="rounded-xl border border-dashed border-border bg-surface p-6 text-sm text-muted">Nothing planned yet.</p>;
  const sheets = sheetsFor && (
    // Every song's songsheet in one place under the run sheet,
    <SectionSongsheets sessionId={sheetsFor} items={plan.flatMap((s) => s.items)} sheetKeys={sheetKeys} onOpen={onOpenSheet} className="rounded-xl border border-border bg-surface p-3 sm:p-4" />
  );
  return (
    <>
    <article
      aria-label="Simplified set"
      className="space-y-[1.15em] py-1 text-[13px] leading-[1.4] text-[#222222] dark:text-[#c9c4bc] [overflow-wrap:anywhere] sm:text-[14px]"
    >
      {sections.map((s) => (
        <section key={s.id} className="space-y-[1.15em]">
          <h2 className="font-bold underline">{s.name}</h2>
          <ol className="space-y-[1.15em]">
            {s.items.map((item, i) =>
              item.kind === "transition" ? (
                <li key={item.id}>
                  <span className="font-bold">{"// Transition"}{item.notes ? ":" : ""}</span>
                  {item.notes ? ` ${item.notes}` : ""}
                </li>
              ) : (
                // Songs are numbered on their own; transitions don't count.
                <SongBlock
                  key={item.id}
                  item={item}
                  n={s.items.slice(0, i + 1).filter((x) => x.kind === "song").length}
                  lead={item.lead_name || leadName(item.lead_id)}
                  highlight={highlight}
                />
              ),
            )}
          </ol>
        </section>
      ))}
    </article>
    {sheets}
    </>
  );
}

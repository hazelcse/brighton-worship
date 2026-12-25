import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoteLoader } from "@/components/note-loader";
import { requireUser } from "@/lib/auth";
import { LANGUAGE_LABEL, SONG_TYPE_LABEL, loadSong, openIssues } from "@/lib/songs";
import { IssueList } from "@/components/songs/issue-list";
import { ReviewButton } from "@/components/songs/review-button";
import { SequenceView } from "@/components/sessions/sequence-builder";
import { songSteps } from "@/lib/session-plan";
import { SongDetailsForm } from "@/components/songs/song-details-form";
import { SongLinks } from "@/components/songs/song-links";
import { SongKeyButton, SongKeyPopup, SongKeyProvider, SongKeySheet } from "@/components/songs/song-key";
import { SongMoreMenu, SongPanel } from "@/components/songs/song-panels";
import { SongVersions } from "@/components/songs/song-versions";
import { SongsheetPreview } from "@/components/songs/songsheet-preview";
import { DeleteSongDialog } from "@/components/songs/delete-song-dialog";
import { ClearMissingButton, RaiseIssueButton } from "@/components/songs/raise-issue-button";
import { DuplicateSongsheetsButton } from "@/components/songs/duplicate-songsheets";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ sheet?: string; edit?: string; duplicates?: string }> };

async function SongView({ params, searchParams }: Params) {
  const user = await requireUser();
  if (!user.can("songs.view")) notFound();
  const [{ id }, { sheet, edit, duplicates }] = await Promise.all([params, searchParams]);
  const data = await loadSong(id);
  if (!data) notFound();
  const { song, versions, links, reports } = data;

  const issues = openIssues(versions, song.reviewed_at);
  const canEdit = user.can("songs.edit");
  const hasPreview = versions[0]?.scan_status === "done";
  const canEditLinks = user.can("songs.edit_links");
  // The pencil edits whatever this person may change: the details, the links, or both.
  const editing = (canEdit || canEditLinks) && edit === "1";
  const canDelete = user.can("songs.delete");
  const canTranspose = user.can("songs.transpose") && hasPreview;

  const detailsPanel = `song-details-${song.id}`;
  const scannerPanel = `song-scanner-${song.id}`;
  const deleteDialog = `song-delete-${song.id}`;
  const menuOptions = [
    { label: "Details", panelId: detailsPanel },
    { label: "Scanner", panelId: scannerPanel },
    ...(canDelete ? [{ label: "Delete song", panelId: deleteDialog, danger: true }] : []),
  ];

  return (
    <SongKeyProvider original={versions[0]?.keys?.[0] ?? null}>
      <div className="space-y-6">
        {/* Transpose (− key + in a popup under it, song-key.tsx), raise an issue (flag) and ⋮ (Details,
            Scanner, Delete song). Below 1024px they're in this toolbar at the top of the screen, like the
            session editor's (full width, a line under it, on --background); from 1024px they're at the
            right of the title instead (26 Dec 2026, owner's request).
            mb-3: 12px down to "← Songs" (not the page's 24px), 8 Dec 2026, owner's request. space-y-6
            gives this element its 24px as a bottom margin (Tailwind v4), so mb-3 replaces it. */}
        <div className="-mx-4 -mt-6 mb-3 flex items-center justify-end gap-1 border-b border-border bg-background px-2 py-1.5 sm:-mx-6 sm:px-4 lg:hidden">
          {canTranspose && <SongKeyButton />}
          <RaiseIssueButton songId={song.id} title={song.title} variant="toolbar" />
          <SongMoreMenu options={menuOptions} />
        </div>
        {canTranspose && <SongKeyPopup place="toolbar" />}

        {/* While editing, the back arrow leaves edit mode (edits are dropped) and shows the song. */}
        <Link href={editing ? `/songs/${song.id}` : "/songs"} scroll={!editing} className="text-sm text-muted hover:text-foreground">
          {editing ? "← Back to song" : "← Songs"}
        </Link>

        {canTranspose && <SongKeyPopup place="title" />}
        <header className="space-y-1">
          <div className="flex items-start justify-between gap-3">
            <h1 className="min-w-0 break-words font-display text-xl font-semibold leading-tight sm:text-2xl">
              {song.title}
              {(canEdit || canEditLinks) && !editing && (
                <Link
                  href={`/songs/${song.id}?edit=1`}
                  scroll={false}
                  aria-label="Edit song details"
                  title="Edit song details"
                  className="ml-3 inline-flex translate-y-[-0.1em] items-center border-b-2 border-transparent pb-0.5 align-middle text-muted opacity-70 transition hover:border-current hover:opacity-100"
                >
                  <PencilIcon />
                </Link>
              )}
            </h1>
            {/* From 1024px (below that they're in the toolbar). One title line tall (24px at leading-tight), so
                they sit on the title's first line; -mr-2 lines the ⋮ itself up with the page's edge. */}
            <div className="-mr-2 flex h-[30px] shrink-0 items-center gap-1 max-lg:hidden">
              {canTranspose && <SongKeyButton />}
              <RaiseIssueButton songId={song.id} title={song.title} />
              <SongMoreMenu options={menuOptions} />
            </div>
          </div>
          {song.artist && <p className="text-sm text-muted">{song.artist}</p>}
        </header>

        {song.missing_from_drive_at && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-300 bg-stone-100/70 p-4">
            <div>
              <h2 className="font-semibold">Missing from Google Drive</h2>
              <p className="text-sm text-muted">
                This songsheet was removed from the Drive folder on{" "}
                {new Date(song.missing_from_drive_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}. The app still
                has its copy, so the song works as normal. It clears itself if the file is added back.
              </p>
            </div>
            {canEdit && <ClearMissingButton songId={song.id} />}
          </section>
        )}

        {song.duplicate_drive_at && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
            <div>
              <h2 className="font-semibold">Two or more songsheets in Google Drive</h2>
              <p className="text-sm text-muted">
                The Drive folder has more than one songsheet for this song. The app is still using one of them.
                {canEdit && user.can("songs.create") ? " Compare them and keep one." : " Someone who looks after the song library will choose which one to keep."}
              </p>
            </div>
            {canEdit && user.can("songs.create") && <DuplicateSongsheetsButton songId={song.id} title={song.title} openNow={duplicates === "1"} />}
          </section>
        )}

        {(reports.length > 0 || issues.length > 0) && (
          <section
            aria-labelledby="issues-title"
            className="space-y-4 rounded-xl border border-border bg-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="issues-title" className="font-semibold">
                {reports.length + issues.length === 1 ? "1 thing" : `${reports.length + issues.length} things`} to check
              </h2>
              {canEdit && <ReviewButton songId={song.id} />}
            </div>
            <IssueList
              issues={[
                ...reports.map((r) => ({
                  code: `report-${r.id}`,
                  severity: "warning" as const,
                  source: r.by,
                  message: r.message,
                  note: new Date(r.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
                })),
                ...issues.map((i) => ({ ...i, source: "Scanner" })),
              ]}
            />
          </section>
        )}

        {/* Just the sheet: Details and the scanner's card are popups from the ⋮ (phones and tablets
            25 Dec 2026, every screen since 26 Dec, owner's request). */}
        {hasPreview ? (
          // Phones and tablets: out through the page padding, edge to edge of the screen (owner's request).
          // From 1024px: centred, and sized by the window's height so most of page 1 shows without scrolling
          // (26 Dec 2026, owner's request). 11rem: what's above the sheet; never under 576px, to stay readable.
          <div className="max-lg:-mx-4 max-lg:sm:-mx-6 lg:mx-auto lg:max-w-[max(36rem,calc((100dvh-11rem)*0.8))]">
            <SongKeySheet songId={song.id} versionId={versions[0].id} title={song.title}>
              <SongsheetPreview
                versionId={versions[0].id}
                previewPages={versions[0].preview_pages ?? null}
                title={song.title}
                openFullSize={sheet === "1"}
              />
            </SongKeySheet>
          </div>
        ) : (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted">
            {versions[0] ? "The songsheet can't be shown yet. Open Scanner in the ⋮ menu to check on it." : "No songsheet yet."}
          </p>
        )}
      </div>

      <SongPanel id={detailsPanel} title="Details" editing={editing}>
        {/* The details 12px (2 Dec 2026, at the owner's request). */}
        <div className="p-4 pt-3 sm:p-5 sm:pt-4">
          {editing ? (
            <SongDetailsForm
              song={song}
              links={links}
              canEditDetails={canEdit}
              canEditLinks={canEditLinks}
            />
          ) : (
            // One line each ("Type  Worship"); sequence, themes, links and notes keep their label above.
            <dl className="space-y-2 text-xs [overflow-wrap:anywhere]">
              <ReadOnly
                label="Type"
                value={song.type ? SONG_TYPE_LABEL[song.type] + (song.type_is_estimate ? " (estimated)" : "") : null}
              />
              <ReadOnly label="Tempo" value={song.bpm ? `${Number(song.bpm)} bpm` : null} />
              <ReadOnly label="Language" value={LANGUAGE_LABEL[song.language]} />
              <ReadOnly label="Original key" value={song.original_key} />
              <ReadOnly label="Suggested key" value={song.suggested_key} />
              {song.time_signature && <ReadOnly label="Time signature" value={song.time_signature} />}
              <div className="pt-2">
                <dt className="text-muted">Standard sequence</dt>
                <dd className="mt-1">
                  <SequenceView steps={songSteps(song.standard_steps, song.standard_sequence)} compact />
                </dd>
              </div>
              <ReadOnly label="Themes" value={song.themes.join(", ").toLowerCase()} stacked />
              <SongLinks links={links} />
              <div className="pt-2">
                <dt className="text-muted">Additional notes</dt>
                <dd className="mt-0.5 whitespace-pre-line font-medium">{song.notes || "—"}</dd>
              </div>
            </dl>
          )}
        </div>
      </SongPanel>

      <SongPanel id={scannerPanel} title="Scanner">
        <SongVersions
          songId={song.id}
          version={
            versions[0]
              ? {
                  id: versions[0].id,
                  file_name: versions[0].file_name,
                  key_display: versions[0].key_display,
                  alternate_keys: versions[0].alternate_keys,
                  scan_status: versions[0].scan_status,
                  scan_error: versions[0].scan_error,
                  issues: versions[0].issues,
                  hasPdf: (versions[0].preview_pages ?? 0) > 0,
                  keyInfo: {
                    keys: versions[0].keys ?? [],
                    alternates: versions[0].alternate_keys ?? [],
                    confirmedAt: versions[0].key_confirmed_at ?? null,
                    confirmedBy: versions[0].confirmer?.full_name || versions[0].confirmer?.email || null,
                    scannerKeys: versions[0].scanned_keys ?? null,
                    scannerAlternates: versions[0].scanned_alternates ?? [],
                  },
                }
              : null
          }
          canReplace={user.can("songs.create") && canEdit}
          canRescan={canEdit}
        />
      </SongPanel>
      {canDelete && <DeleteSongDialog id={deleteDialog} songId={song.id} title={song.title} />}
    </SongKeyProvider>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
      <path d="m14.5 5.5 3 3" />
    </svg>
  );
}

/** A detail on one line: the label in a fixed-width muted column, the value beside it. stacked: label above. */
function ReadOnly({ label, value, stacked = false }: { label: string; value: string | null | undefined; stacked?: boolean }) {
  if (stacked) {
    return (
      <div className="pt-2">
        <dt className="text-muted">{label}</dt>
        <dd className="mt-0.5 font-medium">{value || "—"}</dd>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <dt className="w-28 shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 font-medium">{value || "—"}</dd>
    </div>
  );
}

export default function SongPage({ params, searchParams }: Params) {
  return (
    <Suspense fallback={<NoteLoader label="Loading the song" className="py-24" />}>
      <SongView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

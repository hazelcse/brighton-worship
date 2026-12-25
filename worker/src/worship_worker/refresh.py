"""Session songsheets made by an older scanner or transposer, remade by the current one.

Every transposed PDF the website keeps is stored under TRANSPOSER_REV: a fingerprint of the code
that reads and transposes songsheets (music.py, scanner.py, transpose.py, ...). Any change to that
code gives a new fingerprint, so after a deploy every kept copy is out of date. On startup the
worker finds them and makes them again, one at a time:

- library songs in a session's key: transposed/<sha256>/<rev>/<key>.pdf, listed in
  transposed_songsheets (shared by every session in that key). The song page keeps copies there too,
  in any key someone looked at (it loads all of them once transpose is tapped): those no session
  plays are only removed, or every deploy could mean hours of remaking;
- worship leaders' own Word sheets: session-uploads/<session>/<sheet>.<key>.<rev>.pdf.

Only the PDFs change: the copies keep their place (the same row, the same sheet and key), so the
website still asks for them at the same address and people's notes on them stay. Session plans,
song sequences and notes are never touched. A copy that can't be remade is removed instead, and
the website makes it the next time someone opens it.
"""

from __future__ import annotations

import hashlib
import logging
import re
import threading
from pathlib import Path

from . import ingest
from .music import MAJOR_KEY_NAMES, NOTE_TO_PC
from .preview import docx_to_pdf
from .transpose import transpose_docx, transposed_file_name

log = logging.getLogger(__name__)

# The code whose output is a transposed songsheet. Line endings are ignored, so a checkout on
# Windows and on Linux give the same fingerprint.
_SOURCES = ("music.py", "scanner.py", "docx_text.py", "transpose.py", "fonts.py", "preview.py")


def _fingerprint() -> str:
    h = hashlib.sha256()
    here = Path(__file__).parent
    for name in _SOURCES:
        h.update(name.encode())
        h.update((here / name).read_bytes().replace(b"\r\n", b"\n"))
    return "t" + h.hexdigest()[:10]


TRANSPOSER_REV = _fingerprint()

BUCKET = ingest.BUCKET
UPLOADS = "session-uploads"
_UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
# <sheet id>.<key>.pdf (before versions) or <sheet id>.<key>.<rev>.pdf
_UPLOAD_COPY = re.compile(rf"^(?P<sheet>{_UUID})\.(?P<key>[A-G](?:sharp|b)?)(?:\.(?P<rev>[A-Za-z0-9]+))?\.pdf$")

_running = threading.Lock()


def _slug(key: str) -> str:
    return key.replace("#", "sharp")


def _unslug(slug: str) -> str:
    return slug.replace("sharp", "#")


def library_copy_path(sha256: str, key: str) -> str:
    """Where the website looks for a library song's sheet in `key` (see web/src/lib/session-songsheets.ts)."""
    return f"transposed/{sha256}/{TRANSPOSER_REV}/{_slug(key)}.pdf"


def _all_rows(query, page: int = 1000) -> list[dict]:
    out: list[dict] = []
    while True:
        rows = query.range(len(out), len(out) + page - 1).execute().data or []
        out += rows
        if len(rows) < page:
            return out


def _transposed_pdf(docx: bytes, file_name: str, key: str, from_key: str | None) -> tuple[bytes, str]:
    out, report = transpose_docx(docx, target_key=key, semitones=None, from_key=from_key or None)
    name = transposed_file_name(file_name, report.from_key, report.semitones, report.to_key)
    return docx_to_pdf(out), name.rsplit(".", 1)[0] + ".pdf"


def _major_key(raw: str | None) -> str | None:
    """The key name copies are kept under, from a session's key ("C#", "Bbm"). As majorKey in the website."""
    m = re.match(r"\s*([A-Ga-g])\s*([#b♯♭]?)", raw or "")
    if not m:
        return None
    pc = NOTE_TO_PC[m[1].upper()]
    return MAJOR_KEY_NAMES[(pc + {"#": 1, "♯": 1, "b": -1, "♭": -1}.get(m[2], 0)) % 12]


def _session_keys(db) -> set[tuple[str, str | None]]:
    """(song, key) for every library song in a session, with the key it changes to."""
    rows = _all_rows(db.table("worship_session_items").select("song_id, key, transpose_to").order("id"))
    return {(r["song_id"], _major_key(k)) for r in rows if r.get("song_id") for k in (r.get("key"), r.get("transpose_to"))}


def refresh_library_copies(db) -> dict:
    """Remake every library song's sheet kept in a session's key by an older transposer; remove the rest."""
    store = db.storage.from_(BUCKET)
    rows = _all_rows(db.table("transposed_songsheets").select("version_id, key, path").order("created_at"))
    ids = list({r["version_id"] for r in rows})
    versions: dict[str, dict] = {}
    for i in range(0, len(ids), 100):
        for v in (db.table("song_versions")
                  .select("id, song_id, file_sha256, docx_path, original_path, file_name, keys, key_confirmed_at")
                  .in_("id", ids[i:i + 100]).execute().data or []):
            versions[v["id"]] = v

    wanted = _session_keys(db) if rows else set()
    done = removed = failed = 0
    for r in rows:
        v = versions.get(r["version_id"])
        if v and r["path"] == library_copy_path(v["file_sha256"], r["key"]):
            continue
        try:
            if not v:
                raise LookupError("its songsheet is gone")
            if (v["song_id"], r["key"]) not in wanted:
                raise LookupError("no session plays it in this key")
            confirmed = v["keys"][0] if v.get("key_confirmed_at") and v.get("keys") else None
            docx = store.download(v["docx_path"] or v["original_path"])
            pdf, name = _transposed_pdf(docx, v["file_name"], r["key"], confirmed)
            old, path = r["path"], library_copy_path(v["file_sha256"], r["key"])
            store.upload(path, pdf, {"content-type": "application/pdf", "upsert": "true"})
            (db.table("transposed_songsheets").update({"path": path, "file_name": name})
             .eq("version_id", r["version_id"]).eq("key", r["key"]).execute())
            if old != path:
                store.remove([old])
            done += 1
        except Exception as e:  # noqa: BLE001 - one bad sheet mustn't stop the rest
            log.log(logging.INFO if isinstance(e, LookupError) else logging.WARNING, "Songsheet %s in %s not remade (%s); removed, so it's made when next opened", r["version_id"], r["key"], e)
            try:
                db.table("transposed_songsheets").delete().eq("version_id", r["version_id"]).eq("key", r["key"]).execute()
                store.remove([r["path"]])
                removed += 1
            except Exception:  # noqa: BLE001
                failed += 1
    return {"remade": done, "removed": removed, "failed": failed}


def _listing(store, path: str) -> list[dict]:
    out: list[dict] = []
    while True:
        page = store.list(path, {"limit": 1000, "offset": len(out)}) or []
        out += page
        if len(page) < 1000:
            return out


def _session_sheets(db, session_id: str) -> dict[str, dict]:
    """The attached songsheets of a session's published plan, by id."""
    rows = (db.table("worship_session_items").select("sheet, worship_session_sections!inner(session_id)")
            .eq("worship_session_sections.session_id", session_id).execute().data or [])
    return {s["id"]: s for r in rows if isinstance(s := r.get("sheet"), dict) and s.get("id")}


def refresh_session_uploads(db) -> dict:
    """Remake worship leaders' own Word sheets transposed by an older transposer."""
    store = db.storage.from_(BUCKET)
    done = removed = failed = 0
    for folder in _listing(store, UPLOADS):
        session_id = folder.get("name") or ""
        if not re.fullmatch(_UUID, session_id):
            continue
        base = f"{UPLOADS}/{session_id}"
        stale = [(f["name"], m) for f in _listing(store, base)
                 if (m := _UPLOAD_COPY.match(f.get("name") or "")) and m["rev"] != TRANSPOSER_REV]
        if not stale:
            continue
        sheets = _session_sheets(db, session_id)
        for name, m in stale:
            old = f"{base}/{name}"
            new = f"{base}/{m['sheet']}.{m['key']}.{TRANSPOSER_REV}.pdf"
            sheet = sheets.get(m["sheet"])
            try:
                if not (sheet and sheet.get("transposable") and sheet.get("key")):
                    raise LookupError("not in the published plan")
                docx = store.download(f"{base}/{m['sheet']}.docx")
                pdf, _ = _transposed_pdf(docx, sheet.get("file_name") or "songsheet.docx", _unslug(m["key"]), sheet["key"])
                store.upload(new, pdf, {"content-type": "application/pdf", "upsert": "true"})
                store.remove([old])
                done += 1
            except Exception as e:  # noqa: BLE001
                # The website makes it again (with what the plan says then) when it's next opened.
                log.info("Session %s: own songsheet %s not remade (%s); removed", session_id, name, e)
                try:
                    store.remove([old])
                    removed += 1
                except Exception:  # noqa: BLE001
                    failed += 1
    return {"remade": done, "removed": removed, "failed": failed}


def refresh_all() -> dict | None:
    """Both kinds, one at a time (LibreOffice). None if a refresh is already running."""
    if not _running.acquire(blocking=False):
        return None
    try:
        db = ingest.client()
        result = {"rev": TRANSPOSER_REV, "library": refresh_library_copies(db), "uploads": refresh_session_uploads(db)}
        log.warning("Session songsheets refreshed for transposer %s: %s", TRANSPOSER_REV, result)
        return result
    finally:
        _running.release()


def start_in_background() -> None:
    def run() -> None:
        try:
            refresh_all()
        except Exception:  # noqa: BLE001 - never take the worker down; next start tries again
            log.exception("Refreshing session songsheets failed")

    threading.Thread(target=run, name="songsheet-refresh", daemon=True).start()

"""Remaking kept session songsheets after the scanner or transposer changes (refresh.py)."""

from worship_worker import refresh

SID = "11111111-1111-1111-1111-111111111111"
SHEET = "22222222-2222-2222-2222-222222222222"
GONE = "33333333-3333-3333-3333-333333333333"


class Query:
    def __init__(self, db, table):
        self.db, self.table, self.filters, self.patch, self.action = db, table, [], None, "select"

    def select(self, *_):
        return self

    def order(self, *_):
        return self

    def range(self, lo, hi):
        self.lo, self.hi = lo, hi
        return self

    def in_(self, col, vals):
        self.filters.append(lambda r: r.get(col) in vals)
        return self

    def eq(self, col, val):
        if "." not in col:
            self.filters.append(lambda r: r.get(col) == val)
        return self

    def update(self, patch):
        self.action, self.patch = "update", patch
        return self

    def delete(self):
        self.action = "delete"
        return self

    def execute(self):
        rows = self.db.tables[self.table]
        hit = [r for r in rows if all(f(r) for f in self.filters)]
        if self.action == "update":
            for r in hit:
                r.update(self.patch)
        elif self.action == "delete":
            self.db.tables[self.table] = [r for r in rows if r not in hit]
        elif hasattr(self, "lo"):
            hit = hit[self.lo:self.hi + 1]
        return type("R", (), {"data": hit})()


class Store:
    def __init__(self, files):
        self.files = dict(files)

    def download(self, path):
        return self.files[path]

    def upload(self, path, data, _opts):
        self.files[path] = data

    def remove(self, paths):
        for p in paths:
            self.files.pop(p, None)

    def list(self, path, opts):
        names = {p[len(path) + 1:].split("/")[0] for p in self.files if p.startswith(path + "/")}
        return [{"name": n} for n in sorted(names)][opts["offset"]:opts["offset"] + opts["limit"]]


class Db:
    def __init__(self, tables, files):
        self.tables, self.store = tables, Store(files)
        self.storage = type("S", (), {"from_": lambda _s, _b: self.store})()

    def table(self, name):
        return Query(self, name)


def fake_transpose(docx, file_name, key, from_key):
    return f"{docx.decode()}->{key} from {from_key}".encode(), f"{file_name} ({key}).pdf"


def test_rev_is_a_fingerprint_of_the_code():
    assert refresh.TRANSPOSER_REV.startswith("t") and len(refresh.TRANSPOSER_REV) == 11
    assert refresh._fingerprint() == refresh.TRANSPOSER_REV


def test_library_copies_from_an_older_transposer_are_remade_in_place(monkeypatch):
    monkeypatch.setattr(refresh, "_transposed_pdf", fake_transpose)
    current = refresh.library_copy_path("abc", "F#")
    db = Db(
        {
            "transposed_songsheets": [
                {"version_id": "v1", "key": "Bb", "path": "transposed/abc/r2/Bb.pdf", "file_name": "old.pdf", "created_at": 1},
                {"version_id": "v1", "key": "F#", "path": current, "file_name": "same.pdf", "created_at": 2},
                {"version_id": "v1", "key": "E", "path": "transposed/abc/r2/E.pdf", "file_name": "looked at.pdf", "created_at": 2},
                {"version_id": "v1", "key": "Db", "path": "transposed/abc/r2/Db.pdf", "file_name": "old.pdf", "created_at": 2},
                {"version_id": "gone", "key": "D", "path": "transposed/zzz/r2/D.pdf", "file_name": "x.pdf", "created_at": 3},
            ],
            "song_versions": [
                {"id": "v1", "song_id": "s1", "file_sha256": "abc", "docx_path": "docx/abc.docx", "original_path": None,
                 "file_name": "Song.docx", "keys": ["G"], "key_confirmed_at": "2026-12-01"},
            ],
            "worship_session_items": [
                {"song_id": "s1", "key": "Bbm", "transpose_to": "C#"},
                {"song_id": "s2", "key": "E", "transpose_to": None},
                {"song_id": None, "key": "E", "transpose_to": None},
            ],
        },
        {"docx/abc.docx": b"sheet", "transposed/abc/r2/E.pdf": b"looked at", "transposed/abc/r2/Db.pdf": b"old", "transposed/abc/r2/Bb.pdf": b"old", current: b"fresh", "transposed/zzz/r2/D.pdf": b"orphan"},
    )
    assert refresh.refresh_library_copies(db) == {"remade": 2, "removed": 2, "failed": 0}
    rows = {r["key"]: r for r in db.tables["transposed_songsheets"]}
    # Same row (version and key), new file; the confirmed key is what it's transposed from.
    assert rows["Bb"]["path"] == refresh.library_copy_path("abc", "Bb")
    assert db.store.files[rows["Bb"]["path"]] == b"sheet->Bb from G"
    assert "transposed/abc/r2/Bb.pdf" not in db.store.files
    assert db.store.files[rows["Db"]["path"]] == b"sheet->Db from G"
    # Only looked at on the song page (no session plays this song in E): dropped, not remade.
    assert "E" not in rows and "transposed/abc/r2/E.pdf" not in db.store.files
    # Already current: left alone. A sheet that's gone: its copy is dropped (made on demand).
    assert rows["F#"]["file_name"] == "same.pdf" and db.store.files[current] == b"fresh"
    assert "D" not in rows and "transposed/zzz/r2/D.pdf" not in db.store.files


def test_own_word_sheets_are_remade_from_the_published_plan(monkeypatch):
    monkeypatch.setattr(refresh, "_transposed_pdf", fake_transpose)
    base = f"session-uploads/{SID}"
    db = Db(
        {"worship_session_items": [{"sheet": {"id": SHEET, "key": "E", "transposable": True, "file_name": "Mine.docx"}}, {"sheet": None}]},
        {
            f"{base}/{SHEET}.docx": b"mine",
            f"{base}/{SHEET}.pdf": b"as written",
            f"{base}/{SHEET}.Fsharp.r2.pdf": b"old",
            f"{base}/{GONE}.D.pdf": b"old, not in the plan",
            f"{base}/{SHEET}.G.{refresh.TRANSPOSER_REV}.pdf": b"current",
        },
    )
    assert refresh.refresh_session_uploads(db) == {"remade": 1, "removed": 1, "failed": 0}
    files = db.store.files
    assert files[f"{base}/{SHEET}.Fsharp.{refresh.TRANSPOSER_REV}.pdf"] == b"mine->F# from E"
    assert f"{base}/{SHEET}.Fsharp.r2.pdf" not in files and f"{base}/{GONE}.D.pdf" not in files
    # The sheet as written, its Word file and a current copy are untouched.
    assert files[f"{base}/{SHEET}.pdf"] == b"as written" and files[f"{base}/{SHEET}.docx"] == b"mine"
    assert files[f"{base}/{SHEET}.G.{refresh.TRANSPOSER_REV}.pdf"] == b"current"

"""Take the artist's name out of song titles already in the library.

    uv run python scripts/strip_artist_from_titles.py           # show what would change
    uv run python scripts/strip_artist_from_titles.py --apply   # change it

"Hosanna (Hillsong United)" by Hillsong United becomes "Hosanna"; "Holy Spirit – Jesus Culture"
by Jesus Culture becomes "Holy Spirit". A song with no artist whose title ends with one already in
the library ("In Christ Alone (Passion)") gets that artist, and it leaves the title. New songsheets
are cleaned the same way (scanner.strip_artist, ingest.artist_from_title). A change that would give two songs the same title and artist is skipped
and listed, to be sorted out by hand. Run it before the song_title_artist_key migration.
Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from worker/.env.
"""

from __future__ import annotations

import sys
from datetime import UTC, datetime

from dotenv import load_dotenv

from worship_worker import ingest
from worship_worker.scanner import strip_artist

load_dotenv()


def main(apply: bool) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    db = ingest.client()
    songs = db.table("songs").select("id, title, artist").execute().data
    known = ingest.known_artists(db)
    taken = {(ingest.title_key(s["title"]), ingest.artist_key(s["artist"])): s["id"] for s in songs}
    changed = clashes = 0
    for s in songs:
        new, artist = strip_artist(s["title"], s["artist"]), s["artist"]
        if not artist and (named := ingest.artist_from_title(s["title"], known)):
            new, artist = named
        if new == s["title"]:
            continue
        key = (ingest.title_key(new), ingest.artist_key(artist))
        by = f" by {artist}" if artist else ""
        if taken.get(key, s["id"]) != s["id"]:
            clashes += 1
            print(f"CLASH  {s['title']!r} -> {new!r}{by}: another song already has that title and artist")
            continue
        print(f"{'FIXED' if apply else 'WOULD'}  {s['title']!r} -> {new!r}{by}")
        if apply:
            db.table("songs").update({
                "title": new, "title_key": key[0], "artist": artist, "updated_at": datetime.now(UTC).isoformat(),
            }).eq("id", s["id"]).execute()
        taken.pop((ingest.title_key(s["title"]), ingest.artist_key(s["artist"])), None)
        taken[key] = s["id"]
        changed += 1
    verb = "changed" if apply else "to change (run with --apply)"
    print(f"\n{changed} {verb}, {clashes} clashes")


if __name__ == "__main__":
    main("--apply" in sys.argv[1:])

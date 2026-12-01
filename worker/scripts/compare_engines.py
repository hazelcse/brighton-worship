"""Run both transposer engines over a folder of songsheets and report where they differ.

    uv run python scripts/compare_engines.py FOLDER [FOLDER ...] --out report.csv [--shifts 2,5,9] [--limit N]

FOLDER    .docx songsheets (searched recursively). Nothing is stored or uploaded.
--out     CSV with one row per sheet x shift (keep it outside git: it quotes chart lines)
--shifts  semitones to move each sheet by (default 2,5,9; "all" = 1..11)
--limit   only the first N sheets (for a quick try)

"old" is the worker's own engine, "new" is song-transposer's (TRANSPOSER_ENGINE). Both start from
the same key (the filename's, else the scanner's), so any difference is the engines'.
"""

from __future__ import annotations

import argparse
import csv
import os
import re
import sys
import time
from collections import Counter
from pathlib import Path

from worship_worker.docx_text import extract
from worship_worker.music import NOTE_TO_PC
from worship_worker.scanner import scan_docx
from worship_worker.transpose import transpose_docx, transpose_key

FILENAME_KEY = re.compile(r"\(([A-G][#b]?m?)\)")


def lines_of(data: bytes) -> list[str]:
    """The sheet's non-empty lines, spaces collapsed, so layout-only changes don't count."""
    return [" ".join(line.split()) for line in extract(data).all_lines() if line.strip()]


def run(engine: str, data: bytes, from_key: str, shift: int):
    os.environ["TRANSPOSER_ENGINE"] = engine
    try:
        out, report = transpose_docx(data, semitones=shift, from_key=from_key)
        return out, report, None
    except Exception as e:  # noqa: BLE001 - every failure is a result worth recording
        return None, None, f"{type(e).__name__}: {e}"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("folders", nargs="+", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--shifts", default="2,5,9")
    ap.add_argument("--limit", type=int)
    args = ap.parse_args()
    shifts = list(range(1, 12)) if args.shifts == "all" else [int(s) for s in args.shifts.split(",")]

    sheets = sorted(p for f in args.folders for p in f.rglob("*.docx") if not p.name.startswith("~$"))
    if args.limit:
        sheets = sheets[: args.limit]

    totals: Counter = Counter()
    disagree_keys: list[str] = []
    started = time.time()
    with args.out.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["sheet", "from_key", "scanner_key", "shift", "to_key", "result",
                    "old_error", "new_error", "old_warnings", "new_warnings",
                    "lines_differing", "original", "first_difference_old", "first_difference_new"])
        for i, path in enumerate(sheets, 1):
            data = path.read_bytes()
            source_lines = lines_of(data)
            try:
                scan = scan_docx(data)
                scanner_key = scan.key_regions[0].key if scan.key_regions else None
            except Exception:  # noqa: BLE001
                scanner_key = None
            m = FILENAME_KEY.search(path.name)
            from_key = m[1] if m else scanner_key
            if not from_key:
                totals["no key"] += 1
                w.writerow([path.name, "", "", "", "", "no key", "", "", "", "", "", "", ""])
                continue
            if scanner_key and NOTE_TO_PC[scanner_key.rstrip("m")] != NOTE_TO_PC[from_key.rstrip("m")]:
                disagree_keys.append(f"{path.name}: filename {from_key}, scanner {scanner_key}")

            for shift in shifts:
                old, old_rep, old_err = run("old", data, from_key, shift)
                new, new_rep, new_err = run("new", data, from_key, shift)
                diffs: list[tuple[str, str, str]] = []
                if old and new:
                    a, b = lines_of(old), lines_of(new)
                    src = source_lines if len(source_lines) == len(a) else [""] * len(a)
                    diffs = [(o, x, y) for o, x, y in zip(src, a, b, strict=False) if x != y]
                    if len(a) != len(b):
                        diffs.append(("", f"<{len(a)} lines>", f"<{len(b)} lines>"))
                if old_err or new_err:
                    result = "both failed" if old_err and new_err else ("old failed" if old_err else "new failed")
                else:
                    result = "same" if not diffs else "different"
                totals[result] += 1
                first = diffs[0] if diffs else ("", "", "")
                w.writerow([
                    path.name, from_key, scanner_key or "", shift, transpose_key(from_key, shift), result,
                    old_err or "", new_err or "",
                    " | ".join(old_rep.warnings) if old_rep else "", " | ".join(new_rep.warnings) if new_rep else "",
                    len(diffs), first[0], first[1], first[2],
                ])
            if i % 25 == 0 or i == len(sheets):
                print(f"{i}/{len(sheets)} sheets ({time.time() - started:.0f}s)", file=sys.stderr)

    os.environ.pop("TRANSPOSER_ENGINE", None)
    runs = sum(v for k, v in totals.items() if k != "no key")
    print(f"\n{len(sheets)} sheets x {len(shifts)} shifts = {runs} comparisons")
    for k in ("same", "different", "old failed", "new failed", "both failed", "no key"):
        print(f"  {k:12} {totals[k]}")
    print(f"  filename key and scanner key disagree on {len(disagree_keys)} sheets")
    for line in disagree_keys[:15]:
        print(f"    {line}")
    print(f"\nDetails: {args.out}")


if __name__ == "__main__":
    main()

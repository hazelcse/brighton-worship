# Where this code comes from

Copied unchanged from `duhrell00code/song-transposer`, branch `daryl/last-chord-fixes`, commit
"Move run-together riffs and chords named in notes" (2026-12-01): `transposer/chords.py`,
`grid.py`, `bars.py` and `docx_file.py`. Update this line each time the files are copied again.

`docx_file.transpose_document` needs all four (it imports `bars.py` inside a function, so a
missing copy only fails when a sheet is transposed). The chart builder, PDF reader (`pymupdf`,
AGPL) and the template readers are not copied.

**Don't edit these files here.** Fix bugs in `song-transposer` and copy the files across again,
so the two don't drift apart. Whether to keep copying or to share the code as a package is still
to be agreed.

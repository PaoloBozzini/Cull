# Cull

A desktop app for the boring part of photography: getting a card's worth of RAW+JPG
pairs off the camera, throwing most of them away, and handing the survivors to an
editor.

It is built around one idea — **you never wait for a RAW to decode.** Import writes a
1920px JPG proxy for every photo, and the whole culling session runs on those. The RAW
sits untouched on disk until you export, then travels with the JPG you kept.

Cull is macOS, Windows and Linux (Electron), keyboard-first, and stores nothing outside
the folder holding your photos.

## Why it exists

The workflow started as two bash scripts, still in [`reference/`](reference/):

- `organize_photos.sh` — copy a card into `DAY/{RAW,JPG,JPG_lowres}` folders, dated from EXIF
- `sync_selected.sh` — collect the keepers into `Selected/{JPG,RAW,Edited}`

They worked, but culling meant a Finder window and renaming files with a leading `+`.
This app is the same pipeline with a real UI on the middle step. The `Selected/` tree it
exports is compared against the original script's output byte for byte in the test
suite, so you can go back to the scripts at any point.

## What it does

**Import** — point at an SD card or a folder. Cull reads `DateTimeOriginal` with
exiftool, buckets by capture day (undated files go to `sconosciuta`, the script's
spelling), pairs each JPG with its RAW by filename stem, and copies. Move is available
but has to be chosen explicitly.

**Cull** — a grid and a loupe. Pick, reject, rate 1–5, colour-label, filter to what you
flagged, compare two frames side by side, check the histogram and the EXIF without
leaving the keyboard.

**Export** — every picked photo's JPG and RAW copied into `Selected/`, ready for
Lightroom or Capture One. Picks with no matching RAW are reported rather than silently
dropped.

Flags are non-destructive: nothing is renamed, nothing is overwritten, and the originals
are read-only for the app's whole lifetime.

## Keyboard

Photo Mechanic / Lightroom muscle memory. `?` shows this inside the app.

| Key             | Action                                          |
| --------------- | ----------------------------------------------- |
| `←` `→` / space | previous / next photo                           |
| `P`             | pick                                            |
| `X`             | reject                                          |
| `U` / `0`       | clear the pick flag (rating and colour survive) |
| `1`–`5`         | rating                                          |
| `6`–`9`         | red / yellow / green / blue — same key clears   |
| `Enter`         | grid ⇄ loupe                                    |
| `Z`             | fit ⇄ 1:1                                       |
| `C`             | 2-up compare                                    |
| `Tab`           | swap which side of a compare the keys apply to  |
| `I`             | EXIF overlay                                    |
| `H`             | histogram                                       |
| `?`             | keyboard hints                                  |
| `Esc`           | back to the grid                                |

## What a library looks like

A library is just a folder. Import fills it in:

```
MyTrip/
  2026-07-14/
    RAW/          DSC_0142.NEF
    JPG/          DSC_0142.JPG
    JPG_lowres/   DSC_0142_lowres.jpg     1920px proxy, what you cull on
  2026-07-15/
    ...
  sconosciuta/                            no readable capture date
  Selected/                               written by export
    JPG/  RAW/  Edited/
  .cull/
    cull.db                               flags, ratings, labels
    thumbs/                               grid thumbnails
```

Everything Cull knows lives in `.cull/`, and every path in the database is relative to
the library root with POSIX separators — copy the folder to another machine, or to
another OS, and your flags come with it. Delete `.cull/` and you are left with exactly
the tree the bash scripts produced.

## Install

There are no published releases yet. Two ways to get a build:

**From CI** — every push to `main` builds a `.dmg`, an `.exe` and an `.AppImage`. Open
the latest green run under [Actions](https://github.com/PaoloBozzini/Cull/actions) and
download the artifact for your platform.

**From source:**

```sh
git clone https://github.com/PaoloBozzini/Cull.git
cd Cull
npm install
npm run build:mac      # -> release/Cull-<version>-arm64.dmg
npm run build:win      # -> release/Cull-<version>-x64.exe
npm run build:linux    # -> release/Cull-<version>-x64.AppImage
```

Each installer is built on its own platform — cross-building a Windows installer from a
Mac needs wine, and the native modules want to be rebuilt against the real toolchain
anyway. That is why CI runs a three-OS matrix.

macOS builds are **arm64 only** and **unsigned** — there is no Developer ID, so signing
is skipped rather than half-done. Gatekeeper will refuse the first launch. Right-click
the app and choose _Open_, or:

```sh
xattr -dr com.apple.quarantine /Applications/Cull.app
```

No Node, Homebrew or system `exiftool` is needed to run a packaged build — SQLite,
libvips and exiftool ship inside it.

## Development

```sh
npm install            # also downloads Electron and rebuilds native modules
npm run dev            # Vite dev server + an Electron window
npm test               # Vitest
npm run test:coverage  # enforces a coverage floor on the script-behaviour modules
npm run typecheck      # main/preload/shared and renderer are checked separately
npm run lint
npm run format
npm run build          # typecheck + production bundle into out/
```

If `npm run dev` fails with `Error: Electron uninstall`, Electron's postinstall did not
finish downloading its binary:

```sh
node node_modules/electron/install.js
```

CI runs typecheck, lint, format check and coverage on Linux, then builds and tests on
all three platforms. The test suite runs everywhere on purpose: path handling and
case-insensitive JPG/RAW pairing are exactly what differs between a case-sensitive
filesystem and the others.

### Layout

```
src/
  main/       Electron main process — filesystem, imaging, SQLite, IPC handlers
  preload/    the contextBridge surface, exposed as window.cull
  renderer/   React UI
  shared/     types used by all three; the IPC contract lives here
reference/    the bash scripts this app replaces
```

Stack: Electron 43 · Vite 7 · React 19 · TypeScript 6 (strict) · better-sqlite3 · sharp ·
exiftool-vendored · Zustand · Vitest · electron-builder.

A few packages are held back deliberately:

| Package                | Pinned | Reason                                       |
| ---------------------- | ------ | -------------------------------------------- |
| `typescript`           | 6.0.3  | `typescript-eslint@8` peer range is `<6.1.0` |
| `vite`                 | 7.3.6  | `electron-vite@5` peer range excludes Vite 8 |
| `@vitejs/plugin-react` | 5.2.0  | v6 requires Vite 8                           |

### Packaging notes

Three dependencies have to exist as real files rather than inside the asar archive,
because they are `dlopen`ed or spawned:

| Dependency             | Why                                    |
| ---------------------- | -------------------------------------- |
| `better-sqlite3`       | native `.node` binding                 |
| `sharp` / `@img`       | native binding plus the libvips dylib  |
| `exiftool-vendored.pl` | a Perl script that gets run as a child |

They are listed under `asarUnpack` in `electron-builder.yml`. `exiftool-vendored`
rewrites `app.asar` to `app.asar.unpacked` on its own, but only finds the binary if it
was actually unpacked — miss that and EXIF reads fail in the packaged app while working
perfectly in dev. exiftool also needs a Perl interpreter; macOS ships one at
`/usr/bin/perl`.

## Design decisions

**Selection lives in SQLite, not in filenames.** The old workflow marked a keeper by
renaming its JPG with a leading `+`. Cull stores pick / reject / rating / colour as
flags and never touches a filename. Interop is preserved where it matters: exporting
picks reproduces the exact `Selected/{JPG,RAW,Edited}` layout the script produced.

**The database sits inside the library**, at `LIB/.cull/cull.db`, rather than in the
user's application-support folder. A library is self-describing and portable; two
libraries never collide.

**Non-destructive by default.** Import and export copy. Moving is explicit and
confirmed. Nothing is ever overwritten.

**RAW files are never decoded.** Not at import, not in the loupe, not for the histogram
— that all runs off the JPG proxy. It is what keeps a 1500-frame session responsive
without a RAW decoder in the dependency tree.

## Status

The pipeline works end to end: import a card, browse by day, cull, export the picks.
Remaining work is tracked as issues under the `Polish` milestone. Bug reports and pull
requests are welcome; if you are planning something large, open an issue first so we can
agree on the shape of it.

## License

MIT — see [LICENSE](LICENSE).

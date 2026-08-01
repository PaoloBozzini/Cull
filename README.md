# Cull

Keyboard-driven photo import, culling and export for RAW+JPG shooters.

Replaces a pair of bash scripts (kept in [`reference/`](reference/) as the behavioural
source of truth) with a desktop app: import off the card, organise by capture date, cull
fast on the JPGs, export the keepers with their RAWs.

RAW files are never decoded — culling happens on the paired JPG, and the RAW comes along
for the ride.

## Status

Scaffold only. Work is tracked as GitHub issues under the `MVP` milestone.

## Stack

Electron 43 · Vite 7 · React 19 · TypeScript 6 (strict) · better-sqlite3 · sharp ·
exiftool-vendored · Zustand · Vitest · electron-builder

Some packages are deliberately not on `latest`:

| Package                | Pinned | Reason                                       |
| ---------------------- | ------ | -------------------------------------------- |
| `typescript`           | 6.0.3  | `typescript-eslint@8` peer range is `<6.1.0` |
| `vite`                 | 7.3.6  | `electron-vite@5` peer range excludes Vite 8 |
| `@vitejs/plugin-react` | 5.2.0  | v6 requires Vite 8                           |

## Layout

```
src/
  main/       Electron main process — filesystem, imaging, SQLite, IPC handlers
  preload/    contextBridge surface exposed as window.cull
  renderer/   React UI
  shared/     Types shared across all three (the IPC contract lives here)
reference/    The original bash scripts this app replaces
```

## Design decisions

**Selection lives in SQLite, not in filenames.** The old workflow marked keepers by
renaming a JPG with a leading `+`. Cull stores pick / reject / rating as non-destructive
flags and never renames an original. Interop is preserved at export: exporting picks
reproduces the exact `Selected/{JPG,RAW,Edited}` layout the old script produced.

**The database sits inside the library** at `LIB/.cull/cull.db`, with paths stored relative
to the library root, so flags travel with the photos to another machine.

**Non-destructive by default.** Import and export copy; moving is an explicit, confirmed
choice. Nothing is ever overwritten.

## Development

```sh
npm install       # also downloads Electron and rebuilds native modules
npm run dev       # dev server + Electron window
npm run typecheck # tsc over main/preload/shared and renderer separately
npm run lint
npm test
npm run build     # typecheck + production bundle into out/
```

If `npm run dev` fails with `Error: Electron uninstall`, Electron's own postinstall did not
finish downloading its binary. Re-run it:

```sh
node node_modules/electron/install.js
```

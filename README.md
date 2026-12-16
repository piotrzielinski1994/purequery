# purequery

A minimal, keyboard-driven, fully configurable, desktop database client.

Built as a Tauri 2 desktop app with a React 19 + TypeScript frontend on the TanStack
stack (Router, Query, Table, Form, Hotkeys), shadcn/ui + Tailwind v4, and dnd-kit for
sidebar drag-and-drop.

## Prerequisites

- **Node.js** - version pinned in [mise.toml](mise.toml). With [mise](https://mise.jdx.dev) installed, `mise install` provisions it (and it auto-activates on `cd` once `mise activate` is set up).
- **Rust** stable toolchain (`rustc`, `cargo`).
- **Tauri OS prerequisites** - platform-specific system libraries (WebKitGTK on Linux,
  Xcode CLT on macOS, WebView2 + Build Tools on Windows). See
  https://tauri.app/start/prerequisites/

If the Rust toolchain or system prerequisites are missing, `npm start` fails fast with
a build error from Cargo.

Supported engines: **Postgres**, **MySQL**, **SQLite**, **MongoDB**, **SQL Server**, and
**DynamoDB** (PartiQL; connects with a region + optional keys/endpoint, works against real AWS or
DynamoDB Local). The per-database **Backup...** action needs no external tools - purequery generates
the dump itself (Postgres/MySQL -> a data-only `.sql` INSERT script, SQLite -> a file copy, MongoDB
-> a `.jsonl` Extended-JSON export, DynamoDB -> a `.jsonl` item-per-line export).

## Setup

```bash
mise install
npm install
```

## Commands

| Command | Description |
| --- | --- |
| `npm start` | Run the app in development (`tauri dev`). |
| `npm run tauri build` | Build the distributable desktop bundle. |
| `npm run tauri:fast` | Release build without the bundle, for fast iteration. |
| `npm run storybook` | Run Storybook for the app's components on port 6006. |
| `npm run build-storybook` | Build the static Storybook into `storybook-static/`. |

## Installing

- **macOS (Homebrew):** `brew install --cask piotrzielinski1994/tap/purequery`
- **Windows (winget):** `winget install pzielinski.purequery`
- **Any OS (manual):** download the installer for your platform from the [latest Release](https://github.com/piotrzielinski1994/purequery/releases/latest).

Both package manifests are updated automatically on every published Release: the Homebrew cask via
[`publish-cask.yml`](.github/workflows/publish-cask.yml) and the winget manifest via
[`publish-winget.yml`](.github/workflows/publish-winget.yml).

## Features

- **Workspace** - a sidebar tree of databases/folders loaded from a user-picked workspace folder
  (a `purequery.workspace.json` manifest + one `<slug>.db.json` per database); open-content tabs,
  resizable sidebar/content/console splits, `Cmd/Ctrl+B`/`Cmd/Ctrl+J` toggles, command palette
  (`Cmd/Ctrl+K`), drag-and-drop + context menus.
- **Connect & browse** - real connections (Postgres/MySQL/SQLite via `sqlx`, MongoDB, SQL Server via
  `tiberius`, DynamoDB via the AWS SDK); tables group under schema rows (Postgres/SQL Server);
  opening a table fetches its content into a data grid with server-side sort, paging, and in-grid
  editing (a Changes tab stages mutations - record / JSON views included).
- **SQL tab** - a CodeMirror editor with live-schema autocomplete; `;`-separated statements run on
  one held connection (your `BEGIN`/`COMMIT` spans them); saved-script document tabs; query
  **Variables** (`{{name}}`); read-only JS **Script** tab with an injected `db` API in an isolated
  worker.
- **Table extras** - filter row with SQL/JSON syntax, Structure view, FK navigation (Go to table),
  mock-data generator, read-only mode (F11), manual-commit transactions (F12).
- **MongoDB** - collections in the sidebar; a Query tab reusing the SQL editor pane with self-contained
  `db.<coll>.<op>(...)` commands; Extended-JSON filters; document CRUD.
- **SQL Server** - full-parity relational engine (browse/query/CRUD/introspection) on the pure-Rust
  `tiberius` driver.
- **DynamoDB** - PartiQL Query tab, browse + simple-key item CRUD, region + keys or the default AWS
  credential chain, `endpoint` override for DynamoDB Local.
- **`.env` files** - `{{process.env.KEY}}` tokens in connection fields and the SQL/Query editor,
  read from a root `.env` (Settings > Env) and per-folder `.env` files (folder `Env` tab, nearest
  folder wins), edited as key/value grids saved with Mod+S; resolved only at connect, backup and Run.
  The files hold secrets: gitignore them.
- **Themes** - light/dark/system plus per-mode color overrides of the app + editor tokens.
- **Keyboard shortcuts** - every action rebindable and in the command palette, scoped (global / tabs / grid / sidebar / editor);
  sparse overrides persist in `keymap.json`.

## Releases & auto-update

Releases are cut by the `Release` GitHub Actions workflow (`workflow_dispatch`,
input a tag like `v0.2.0`) - it builds macOS / Windows / Linux bundles via
`tauri-action` and publishes a draft GitHub release with the installers plus
updater artifacts (`.sig` files + a `latest.json`).

The app self-updates via the Tauri v2 updater plugin: on launch (and via
**Settings > Updates > Check for updates**) it reads
`releases/latest/download/latest.json` and, on a newer signed version, shows a
persistent toast with an **Update now** action that downloads and relaunches.

Signing requires two GitHub repo secrets consumed by the release workflow:
`TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (the
minisign keypair whose public half is baked into `tauri.conf.json`
`plugins.updater.pubkey`). **Caveat:** auto-update only works *forward* from the
first updater-enabled release - a build already installed predating the updater
must be upgraded by a manual download once.

Updates download a delta patch when they can. After the build, the Release
workflow diffs each new updater artifact against the one the previous published
release lists for the same platform key and uploads the patches plus a
`deltas.json` into the draft release. The app applies the patch to its cached
copy of the artifact it installed last, checks the patch hash, the result hash
and the minisign signature, and installs it. Any miss or failed check falls back
to the full download. An install caches its first artifact on its first in-app
update with this feature, so the first patch download comes on the second
in-app update.

UI conventions (no rounded corners, 1px dividers, density, etc.) live in
[docs/design.md](docs/design.md).
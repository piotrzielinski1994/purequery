# .env support

Port of the purerequest `.env` feature (`{{process.env.KEY}}`, root + per-folder, nearest folder wins). Plan: [plan.md](plan.md "Implementation plan of this feature").

## Summary

- What: purequery reads a root .env and a folder .env per sidebar folder, and replaces each env token `{{process.env.KEY}}` with the effective env value of the database: in the connection fields at connect time, and in the SQL/Mongo editor text on Run (next to the existing `{{name}}` query variables of `src/lib/workspace/variables.ts`).
- Why: today host, port, user, password, URI and AWS keys sit as plaintext in the `<slug>.db.json` files of the workspace folder; a gitignored `.env` keeps secrets out of them.
- Reference: purerequest ADR rows 2026-06-20 (`.env` namespace, `{{process.env.KEY}}` only) and 2026-06-26 (per-folder inheritable `.env`, nearest folder wins, root base, Settings root editor, folder Env tab, `READONLY_FILE` regex), `docs/data-format.md` `## .env namespace`, `parseDotenv` (`src/lib/workspace/environment.ts`), `resolveProcessEnv` (`src/lib/workspace/resolve.ts`), `planReconcile` (`src/lib/workspace/reconcile.ts`).
- purequery today: folders have no content tab (a plain click toggles expand; `ActiveCard` in `content.tsx` renders only Settings, table and database cards); `tauri-fs.ts` `collect` reads only `MANAGED_FILE` (`folder.json`, `*.db.json`, manifest); `port` is a `number` in the model and the Settings tab port input (`Number(value) || 0`); `use-connection.ts` `connect` writes the config it connected with back into the tree (`updateDatabaseConfig`); backup sends `connectionOf(node)` to `estimate_backup_rows` / `backup_database`.
- No Rust change: every env token resolves in the frontend before a Tauri command gets the config or the statement.
- Out of scope: `{{name}}` variables in connection fields; env token in the table filter row and the JS Script tab; completion or highlight inside connection inputs; encryption or OS keychain; writing a `.gitignore`; watching `.env` for external edits (read on workspace open).

## Acceptance Criteria

- AC-001: Given a workspace folder with `<root>/.env` and `<dir>/.env` next to a `<dir>/folder.json` at any depth, opening the workspace loads the root .env and each folder .env; parse rules: one `KEY=value` per line, blank lines, lines starting with `#` and lines without `=` are skipped, key and value are trimmed, one pair of matching surrounding `"` or `'` is removed from the value, the value after the first `=` is kept verbatim (`=` and `#` inside it included), a repeated key keeps the last value. A `.env` in a directory without `folder.json` is not loaded.
- AC-002: The effective env of a database is the root .env overlaid by each ancestor folder .env from the outermost to the nearest folder (nearest wins); a database at the workspace root uses only the root .env; `KEY=` defines `KEY` as the empty string; a key in no file is undefined.
- AC-003: Given a database whose connection fields hold env tokens, every connect (row expand, card auto-connect, Connect button, row context menu, command palette) and every backup (row estimate + `backup_database`) sends a config where each `{{process.env.KEY}}` in `host`, `port`, `database`, `user`, `password`, `uri`, `file`, `region`, `accessKeyId`, `secretAccessKey`, `sessionToken` and `endpoint` is replaced by its effective env value; a token may sit anywhere in a field, a field may hold several, whitespace inside the braces is allowed, and the key is `[A-Za-z0-9_]+`.
- AC-004: Given one or more env tokens with an undefined key in the connection fields, connect (or backup) is blocked before any Tauri command: connection status becomes `error` (backup: no dialog), a sticky warning toast reads `Undefined .env key(s): <KEY1>, <KEY2>` (distinct keys, first appearance over the fields in the AC-003 order), and one `warn` line `tree: connect blocked missing_env=<n> database_id=<id>` (backup: `backup: blocked missing_env=<n> database_id=<id>`) is written.
- AC-005: The Port input accepts digits or text with env tokens; the Connect button is enabled for a token port; switching the engine keeps a token port (only another engine's default port is replaced); after resolution the port must be a whole number 1..65535, else connect is blocked with the toast `Port must resolve to a number from 1 to 65535` and one `warn` line `tree: connect blocked invalid_port database_id=<id>`.
- AC-006: `<slug>.db.json` keeps every connection field as typed, with its env tokens, also after a successful connect and after a backup; a numeric port stays a JSON number, a port with a token is a JSON string; a `.db.json` with a string port loads and re-serializes unchanged; no resolved value is ever written to a workspace file or to `settings.json`.
- AC-007: On Run in the SQL or Mongo editor, each `{{process.env.KEY}}` in the run text (selection or whole buffer) is replaced by the effective env value of the database in the same single pass as `{{name}}` variables, before the read-only and manual-commit gates; inserted values are not expanded again (a `{{name}}` variable whose value holds an env token, or a `.env` value holding `{{x}}`, stays literal).
- AC-008: Given Run text with an undefined `{{name}}` or an undefined env token key, nothing is sent; one sticky warning toast lists both kinds (`Undefined variable(s): a`, `Undefined .env key(s): K`, each part only when non-empty, joined by `; `), one History error line carries the same text, and one `warn` line `sql: run blocked missing_vars=<n> missing_env=<m> database_id=<id>` is written.
- AC-009: In the SQL and Mongo editor an env token with a defined key uses the defined-variable colour and an undefined one the undefined-variable colour of F18; hovering a defined token shows the key, the value and its source (`.env` for the root, `<folder name>/.env` for a folder); typing `{{` offers `process.env.<KEY>` for every key of the effective env (source as detail) next to the variables.
- AC-010: With a workspace open, the Settings view shows a `Workspace .env` section (after `Row limit`) with a key/value grid of the root .env (the same grid as the folder `Env` tab: trailing blank row, delete button per row, blank-key rows dropped, values shown in clear text) seeded with the keys parsed from the file, and a Save button enabled only while the grid rows differ from the rows parsed from the file; Save writes the rows as `KEY=value` lines in grid order to `<root>/.env` (creates it when missing; comments of an existing file are dropped), the next connect and Run use it, and one `info` line `workspace: dotenv save scope=root keys=<n>` is written; a write failure keeps the grid rows, shows an error toast `Failed to save .env` and writes one `logError` line `workspace: dotenv save failed scope=root`. With no workspace open the section is not shown.
- AC-011: A folder row context menu gains `Edit .env`; it opens the folder as a content tab (folder icon + folder name) in the focused pane with a tab bar holding one `Env` tab: a key/value grid with the behavior of the database Variables tab (trailing blank row, delete button per row, blank-key rows dropped, values shown in clear text); each edit saves the folder .env through the tree persist path as `KEY=value` lines in grid order (comments of an existing file are dropped on the first edit; the file is unchanged until then) and writes one `workspace: dotenv save scope=folder folder_id=<id> keys=<n>` line at the level the Variables tab uses. The tab closes, restores on relaunch and splits like any other content tab.
- AC-012: A folder .env follows its folder: rename or move writes it in the new directory and removes the old file; deleting the folder removes it; removing the last key removes `<dir>/.env`; the root .env and a `.env` in a directory without `folder.json` are never removed or rewritten by a tree write.
- AC-013: An open connection keeps the values it connected with; after a `.env` edit the next connect, backup and Run use the new effective env.
- AC-014: No log line (frontend facade, Rust, Logs tab, launch log file) contains a `.env` value; `.env` lines carry counts, ids and `scope` only.
- AC-015: `README.md` `## Features` names `.env` support (`{{process.env.KEY}}` in connection fields and the editor, root + per-folder, gitignore it); `CLAUDE.md` records the gotcha that tokens resolve in the frontend at connect/backup/Run and the tree always keeps the unresolved text; `docs/adr.md` gains one row for the decision.

## Test Cases

- TC-001 (happy path, parse): text `# c\n\nA=1\nB = two \nC="q v"\nD='x'\nE=a=b#c\nnoeq\nA=3` -> parse -> `{A:"3",B:"two",C:"q v",D:"x",E:"a=b#c"}`. Maps to: AC-001
- TC-002 (edge, load): fake fs with `.env`, `f/folder.json` + `f/.env`, `f/g/folder.json` + `f/g/.env`, `stray/.env` (no `folder.json`) -> open workspace -> root and both folder files loaded; `stray/.env` not loaded. Maps to: AC-001
- TC-003 (happy path, fold): root `K=r, R=r`, folder `f` `K=f`, `f/g` `K=g, G=g` -> effective env of a database in `f/g` is `{K:"g",R:"r",G:"g"}`, in `f` `{K:"f",R:"r"}`, at root `{K:"r",R:"r"}`. Maps to: AC-002
- TC-004 (edge, empty value): root `K=` -> `{{process.env.K}}` in a password resolves to `""` and connect is not blocked. Maps to: AC-002, AC-004
- TC-005 (happy path, connect): Postgres database with host `{{process.env.H}}`, user `app_{{ process.env.ENV }}`, password `{{process.env.P}}`, `.env` defines all -> Connect button -> `connect_database` receives the resolved host, `app_prod` and the password. Maps to: AC-003
- TC-006 (happy path, all engines): one database per engine (MySQL, SQL Server, SQLite `file`, Mongo `uri` + discrete fields, DynamoDB `region`/`accessKeyId`/`secretAccessKey`/`sessionToken`/`endpoint`) with a token in every field -> connect -> every field arrives resolved. Maps to: AC-003
- TC-007 (happy path, triggers): token config -> connect via row expand, card auto-connect, row context menu and palette -> each sends the resolved config. Maps to: AC-003
- TC-008 (happy path, backup): token config -> row Backup -> `estimate_backup_rows` and `backup_database` receive the resolved config. Maps to: AC-003
- TC-009 (negative, missing key): password `{{process.env.NOPE}}`, host `{{process.env.NOPE2}}` -> Connect -> no `connect_database` call, status `error`, toast `Undefined .env key(s): NOPE2, NOPE`, one `warn` `tree: connect blocked missing_env=2`. Maps to: AC-004
- TC-010 (negative, backup missing key): same database -> Backup -> no `estimate_backup_rows` call, no dialog, toast, `backup: blocked missing_env=2`. Maps to: AC-004
- TC-011 (boundary, port): port `{{process.env.PORT}}` with `PORT=5433` -> sends `5433`; `PORT=0`, `65536`, `54x`, `""` -> blocked with the port toast and `invalid_port`; `PORT=65535` -> sent. Maps to: AC-005
- TC-012 (edge, port input): type `{{process.env.PORT}}` in Port -> Connect enabled; switch engine Postgres -> MySQL -> port text unchanged; numeric `5432` -> switch to MySQL -> `3306`. Maps to: AC-005
- TC-013 (persistence): token config -> successful connect -> serialized `.db.json` still holds the tokens, `"port": "{{process.env.PORT}}"`; a numeric port serializes as a number; a fixture `.db.json` with a string port -> deserialize + serialize -> same text. Maps to: AC-006
- TC-014 (negative, no leak to disk): token config with secret `S3CR3T` -> connect, backup, Run -> no written workspace file and no `settings.json` write contains `S3CR3T`. Maps to: AC-006, AC-014
- TC-015 (happy path, Run): SQL `SELECT {{process.env.T}}, {{n}}` with `T='a'` and variable `n=1` -> Run -> `execute_sql` gets `SELECT a, 1`; Mongo `db.c.find({"t":"{{process.env.T}}"})` -> `execute_mongo` gets the resolved text. Maps to: AC-007
- TC-016 (edge, single pass): variable `n={{process.env.T}}` and `.env` `T={{n}}` -> Run `{{n}} {{process.env.T}}` -> sent text is `{{process.env.T}} {{n}}`. Maps to: AC-007
- TC-017 (edge, read-only gate): read-only database, `.env` `W=DELETE FROM t` -> Run `{{process.env.W}}` -> blocked as a write (gate sees the resolved text). Maps to: AC-007
- TC-018 (negative, Run missing): Run `{{x}} {{process.env.K}}`, neither defined -> nothing sent, toast `Undefined variable(s): x; Undefined .env key(s): K`, one History error line, `sql: run blocked missing_vars=1 missing_env=1`; only `K` missing -> toast `Undefined .env key(s): K`. Maps to: AC-008
- TC-019 (UI, editor): editor with a defined and an undefined env token -> defined uses the defined-variable class, undefined the undefined class; hover on the defined one in a folder database shows key, value, `<folder>/.env`; type `{{` -> options include `process.env.K` with its source. Maps to: AC-009
- TC-020 (UI, Settings root editor): workspace with `# c\nK=1` -> Settings shows one grid row `K` / `1` and the trailing blank row, Save disabled; change the value to `2` -> Save enabled -> Save -> `.env` is `K=2` (comment dropped), `workspace: dotenv save scope=root keys=1`, Save disabled again; next connect uses the new value. Maps to: AC-010, AC-013
- TC-021 (negative, Settings write fails): failing fs -> edit a row -> Save -> grid rows kept, Save stays enabled, error toast `Failed to save .env`, `logError` line. Maps to: AC-010
- TC-022 (edge, Settings no workspace): no workspace open -> Settings has no `Workspace .env` section; workspace without `.env` -> only the blank row, Save disabled; type key `K` value `v` in the blank row + Save -> `.env` is created as `K=v`. Maps to: AC-010
- TC-023 (UI, folder Env tab): folder row context menu -> `Edit .env` -> folder tab opens in the focused pane with the `Env` tab; type key `K` value `v` in the blank row -> `<dir>/.env` is `K=v`, a new blank row shows, log line written; delete the row -> `<dir>/.env` removed. Maps to: AC-011, AC-012
- TC-024 (edge, folder comments): existing `<dir>/.env` `# c\nK=v` -> open tab -> file untouched; edit the value -> file becomes `K=v2` (comment dropped). Maps to: AC-011
- TC-025 (edge, folder tab lifecycle): open a folder tab -> relaunch -> tab restored; split the pane -> both panes show it; close -> gone. Maps to: AC-011
- TC-026 (lifecycle, rename/move/delete): folder `f` with `.env` -> rename to `h` -> `h/.env` written, `f/.env` removed; move into `g` -> `g/h/.env`; delete -> removed; root `.env` and `stray/.env` unchanged through every step. Maps to: AC-012
- TC-027 (edge, open connection): connected database, edit `.env` password -> no reconnect; disconnect + connect -> new value sent. Maps to: AC-013
- TC-028 (negative, logging): capture all log lines across TC-005, TC-009, TC-011, TC-015, TC-018, TC-020, TC-023 with values `S3CR3T` -> no line contains `S3CR3T`. Maps to: AC-014
- TC-029 (docs review): `README.md` Features, `CLAUDE.md` gotcha and `docs/adr.md` row present and match the shipped behavior. Maps to: AC-015

## UI States

| State | Behavior |
| --- | --- |
| Loading | No new loading state: `.env` files load with the workspace; until then Settings shows no `Workspace .env` section and no folder tab can open |
| Empty | Settings: only the blank `key`/`value` row, Save disabled; folder Env tab: only the blank `key`/`value` row |
| Error | Undefined key or invalid port: sticky warning toast, connect/Run blocked; root `.env` write failure: error toast, grid rows kept; folder write failure: existing tree-persist "Save failed" toast |
| Success | Root Save: Save disabled again; folder edit: grid shows the row, file written; connect/Run: as today with resolved values |

### Settings view, workspace open

```text
+------------------------------------------------------------------+
| Settings                                                         |
|                                                                  |
| Theme ...  Row limit ...                                         |
|                                                                  |
| Workspace .env                                                   |
| Root KEY=value pairs; referenced as {{process.env.KEY}}.         |
| +------------------------+------------------------+-------+      |
| | PG_PASSWORD            | s3cret                 | [del] |      |
| | PG_PORT                | 5433                   | [del] |      |
| | key                    | value                  |       |      |
| +------------------------+------------------------+-------+      |
| [ Save ]  (disabled until the rows change)                       |
|                                                                  |
| Shortcuts ...  Updates ...                                       |
+------------------------------------------------------------------+
```

### Settings view, no workspace open

```text
+------------------------------------------------------------------+
| Settings                                                         |
|                                                                  |
| Theme ...  Row limit ...  Shortcuts ...  Updates ...             |
| (no "Workspace .env" section: no workspace folder open)          |
+------------------------------------------------------------------+
```

### Folder tab, Env with keys

```text
+------------------------------------------------------------------+
| [folder icon] analytics   x   | [db] orders   x                  |
+------------------------------------------------------------------+
|  Env                                                             |
+------------------------------------------------------------------+
| PG_PASSWORD              | other-secret             | [del]      |
| REPORT_DB                | reports                  | [del]      |
| key                      | value                    |            |
| (trailing blank row; each edit saves the folder .env)            |
+------------------------------------------------------------------+
```

### Folder tab, Env empty

```text
+------------------------------------------------------------------+
| [folder icon] analytics   x                                      |
+------------------------------------------------------------------+
|  Env                                                             |
+------------------------------------------------------------------+
| key                      | value                    |            |
| (no folder .env yet: only the blank row; first key creates it)   |
+------------------------------------------------------------------+
```

### Database Settings tab with tokens (no layout change)

```text
+------------------------------------------------------------------+
| orders  [ SQL | Views | Script | Variables | Settings ]          |
+------------------------------------------------------------------+
| Host      [ {{process.env.PG_HOST}}                ]             |
| Port      [ {{process.env.PG_PORT}}                ]             |
| User      [ app                                    ]             |
| Password  [ {{process.env.PG_PASSWORD}}      (eye) ]             |
| Database  [ orders                                 ]             |
|                                           [ Connect ]            |
+------------------------------------------------------------------+
```

### Undefined key toast (connect)

```text
+------------------------------------------------------------------+
| (!) Undefined .env key(s): PG_PASSWORD, PG_PORT                  |
|     (sticky warning toast; nothing sent, status = error)         |
+------------------------------------------------------------------+
```

### SQL editor token

```text
+------------------------------------------------------------------+
| SELECT * FROM users WHERE tenant = {{process.env.TENANT}}        |
|                                    ^ emerald when defined,       |
|                                      undefined colour if missing |
| hover:  TENANT = acme   (from: analytics/.env)                   |
| typing {{ -> list: name vars ... process.env.PG_PASSWORD ...     |
+------------------------------------------------------------------+
```

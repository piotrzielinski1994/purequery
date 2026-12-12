# Plan - .env support

Spec: [spec.md](spec.md "What and why of this feature").

Coverage threshold: none (`vitest.config.ts` calls pureui `createVitestConfig`; `node_modules/@pziel/pureui/dist/config/vitest.base.js` sets no `coverage`; no Rust change)

### 1. File Structure

| File | Change | Responsibility |
| --- | --- | --- |
| `src/lib/workspace/dotenv.ts` | Create | Parse and serialize `.env` text, grid rows, effective env of a database (root + ancestor folders, nearest wins, source label) |
| `src/lib/workspace/env-tokens.ts` | Create | `{{process.env.KEY}}` grammar; resolve a `ConnectionConfig` (12 fields, port check) |
| `src/lib/workspace/variables.ts` | Modify (append after line 43) | `substituteTokens`: one pass over `{{name}}` and env tokens; `describeMissing` toast text; `substituteVariables` unchanged |
| `src/lib/workspace/model.ts` | Modify (lines 14, 31, 233-258, 261-266) | `port: number \| string` on `NetworkConnection`/`MongoConnection`; `FolderNode.dotenv?: string` |
| `src/lib/workspace/workspace.ts` | Modify (lines 17, 51, 263-305) | Persisted `port: number \| string`; `mergeDatabaseFile` accepts a string port |
| `src/lib/workspace/disk-format.ts` | Modify (`serializeInto` lines 26-52, `buildLevel` lines 85-146) | Emit `<dir>/.env` from `folder.dotenv`; load it only next to `folder.json`; a `.env` path never creates a folder |
| `src/lib/workspace/reconcile.ts` | Modify (lines 3-23) | `<dir>/.env` is removable only when `current` holds `<dir>/folder.json`; root `.env` never removable |
| `src/lib/workspace/fs.ts` | Modify (line 11) | `writeEnv(rootPath, text)` on `WorkspaceFs` |
| `src/lib/workspace/tauri-fs.ts` | Modify (lines 15-16 regex, `collect` line 41, factory lines 87-104) | Read `.env` files; `writeEnv` writes `<root>/.env` on the write queue |
| `src-tauri/tauri.conf.json` | Modify (`plugins`, line 25) | `"fs": { "requireLiteralLeadingDot": false }` (as purerequest) so the `$HOME/**` scope matches the dotfile `.env` on macOS/Linux too |
| `src/lib/workspace/in-memory-fs.ts` | Modify (whole file, 23 lines) | `writeEnv`; `writeWorkspace` applies `planReconcile` so unmanaged files (root and stray `.env`) survive like on disk |
| `src/components/workspace/workspace-loader.tsx` | Modify (`LoadState` lines 14-17, read effect lines 61-92, provider props lines 156-187) | Pass `rootEnvText` and `onRootEnvSave` |
| `src/components/workspace/workspace-context.tsx` | Modify (`OpenNode` line 143, value type lines 145-296, `indexNodes` lines 387-398, `databaseIdsIn` lines 551-559, props lines 908-940, `removeNodes` lines 1269-1305, value object) | Folder tabs; `rootEnvText`, `saveRootEnv`, `envFor`, `setFolderEnv` |
| `src/components/workspace/resolve-for-command.ts` | Create | Resolve a config before a Tauri command; on a block: sticky warning toast + one `warn` line |
| `src/components/workspace/use-connection.ts` | Modify (`connect` lines 48-87) | Resolve before `connectDatabase`; keep the unresolved config in `setConnection`/`updateDatabaseConfig` |
| `src/components/workspace/tree-row.tsx` | Modify (`runBackup` lines 420-462, folder menu lines 258-275) | Resolve before backup; folder menu item `Edit .env` |
| `src/components/workspace/settings-tab.tsx` | Modify (form type line 47, `changeEngine` lines 466-473, Port input lines 600-607) | Port text with tokens; keep a token port on engine switch |
| `src/components/workspace/sql-tab.tsx` | Modify (`SqlTab` lines 372-397, `SqlPane` props lines 410-440, `submit` lines 545-566, `SqlEditor` props lines 762-772) | Run substitutes env tokens; editor gets `env` |
| `src/components/workspace/sql-editor.tsx` | Modify (token helpers after line 180, completion after line 425, props lines 560-570, extensions memo lines 625-735) | Env token highlight, hover, `{{` completion |
| `src/components/workspace/key-value-grid.tsx` | Create | The Variables grid body (draft, trailing blank row, delete, blank-key drop), labels by `keyLabel` |
| `src/components/workspace/variables-tab.tsx` | Modify (lines 27-118 move out) | Render `KeyValueGrid` with `keyLabel="name"` |
| `src/components/settings/env-section.tsx` | Create | `Workspace .env` section: grid + Save |
| `src/components/workspace/settings-view.tsx` | Modify (line 72) | Render `EnvSection` after `RowLimitSection` |
| `src/components/workspace/folder-card.tsx` | Create | Folder content tab: `Env` tab bar + grid |
| `src/components/workspace/content.tsx` | Modify (lines 42-46) | Folder branch in `ActiveCard` |
| `src/components/workspace/content-header.tsx` | Modify (lines 224-232) | Folder icon on a folder tab |
| `src/components/workspace/workspace-layout.tsx` | Modify (line 154) | Quick open keeps revealing a folder |
| Tests | Create/Modify | See each task |
| `README.md`, `CLAUDE.md`, `docs/adr.md` | Modify | AC-015 |
| `docs/features/20261212214926-dotenv/spec.md`, `plan.md` | Modify | Repo feature-folder convention |

### 2. Tasks

### Task 1: `.env` core (parse, effective env, token resolution)

**Files:** Create `src/lib/workspace/dotenv.ts`, `src/lib/workspace/env-tokens.ts`; Modify `src/lib/workspace/variables.ts`, `src/lib/workspace/model.ts` (`port` type, `FolderNode.dotenv`); Modify `src/components/workspace/settings-tab.tsx` (type only: line 47 `port: number | string`, line 470 `typeof current.port === "number" &&` guard); Test: create `src/lib/workspace/__tests__/dotenv.test.ts`, `env-tokens.test.ts`, `run-tokens.test.ts`.

**Interfaces:**

- Consumes: `TreeNode`, `FolderNode`, `ConnectionConfig`, `Variable` from `model.ts`.
- Produces:
  - `dotenv.ts`: `type EnvEntry = { value: string; source: string }`; `type EnvMap = ReadonlyMap<string, EnvEntry>`; `parseDotenv(text: string): Map<string, string>` (AC-001 rules, one pair of matching `"`/`'` stripped); `dotenvRows(text: string): Variable[]` (`name` = key, parse order); `serializeDotenv(rows: Variable[]): string` (blank keys dropped, `${name.trim()}=${value}` joined by `\n`, no trailing newline, `""` for no rows); `effectiveEnv(tree: TreeNode[], rootText: string, databaseId: string): EnvMap` (source `.env` for root, `<folder name>/.env` for a folder; empty map plus root when the database is not found).
  - `env-tokens.ts`: `ENV_TOKEN = /\{\{\s*process\.env\.([A-Za-z0-9_]+)\s*\}\}/g`; `envKeyOf(token: string): string`; `type ConnectionResolution = { ok: true; config: ConnectionConfig } | { ok: false; kind: "missing-env"; missing: string[] } | { ok: false; kind: "invalid-port" }`; `resolveConnection(config: ConnectionConfig, env: EnvMap): ConnectionResolution` (fields in AC-003 order: `host`, `port`, `database`, `user`, `password`, `uri`, `file`, `region`, `accessKeyId`, `secretAccessKey`, `sessionToken`, `endpoint`; missing keys distinct in first appearance; a string port must match `^\d+$` and be 1..65535 after resolution, then becomes a number; a numeric port passes unchanged).
  - `variables.ts`: `type TokenSubstitution = { ok: true; sql: string } | { ok: false; missingVars: string[]; missingEnv: string[] }`; `substituteTokens(sql: string, variables: Variable[], env: EnvMap): TokenSubstitution` (one regex `/\{\{\s*(?:process\.env\.([A-Za-z0-9_]+)|([A-Za-z0-9_]+))\s*\}\}/g`, one `replace` pass, inserted text never re-scanned); `describeMissing(missingVars: string[], missingEnv: string[]): string` (`Undefined variable(s): a; Undefined .env key(s): K`, each part only when non-empty).
  - `model.ts`: `NetworkConnection.port` and `MongoConnection.port` become `number | string`; `FolderNode.dotenv?: string` (raw file text; absent = no file).
- Tests: TC-001, TC-003, TC-004, TC-011 (pure part: `5433`, `0`, `65536`, `54x`, `""`, `65535`), TC-016, AC-003 field list per engine (pure part of TC-006), AC-004 missing order (pure part of TC-009).

- [ ] Write the failing test
- [ ] Run it, confirm it FAILS for the right reason
- [ ] Write minimal code to pass
- [ ] Run it, confirm it PASSES
- [ ] Commit (`feat(20261212214926-dotenv): AC-001 AC-002 AC-003 AC-005 AC-007 dotenv parse and token resolution`)

### Task 2: Disk layer (load, persist, reconcile, root write)

**Files:** Modify `src-tauri/tauri.conf.json` (`plugins.fs`), `src/lib/workspace/workspace.ts`, `src/lib/workspace/disk-format.ts`, `src/lib/workspace/reconcile.ts`, `src/lib/workspace/fs.ts`, `src/lib/workspace/tauri-fs.ts`, `src/lib/workspace/in-memory-fs.ts`; Test: modify `src/lib/workspace/__tests__/disk-format.test.ts`, `reconcile.test.ts`, `tauri-fs.test.ts`, `in-memory-fs.test.ts`; add `writeEnv` to the two `WorkspaceFs` literals in `src/components/workspace/__tests__/workspace-loader.test.tsx` (lines 117, 322).

**Interfaces:**

- Consumes: `FolderNode.dotenv`, `port: number | string` (Task 1).
- Produces:
  - `serialize` writes `<dir>/.env` = `folder.dotenv` when non-empty; never writes root `.env`.
  - `deserialize` sets `folder.dotenv` from `files["<dir>/.env"]` only when `<dir>/folder.json` exists; `buildLevel` ignores paths whose last segment is `.env` when it collects sub-directories (a stray `stray/.env` must not create a folder `stray`).
  - `mergeDatabaseFile` accepts `typeof port === "number" || typeof port === "string"`; `dehydrateDatabase` writes the port as stored.
  - `planReconcile(current, next)`: `<dir>/.env` not in `next` is removed only when `current` has `<dir>/folder.json`; root `.env` and any other `.env` are never removed.
  - `WorkspaceFs.writeEnv: (rootPath: string, text: string) => Promise<WriteResult>`; Tauri: `mkdir(rootPath, { recursive: true })` then `writeTextFile(\`${rootPath}/.env\`, text)` on the same queue as `writeWorkspace`, error `Failed to write .env: <error>`; `collect` reads `(?:^|\/)\.env$` too.
  - In-memory: `writeWorkspace` = `current` minus `plan.remove` plus `plan.write`; `writeEnv` sets `files[".env"]`.
- Tests: TC-002, TC-013, TC-026 (file-level: rename, move, delete, last key removed, root and stray `.env` kept).

- [ ] Write the failing test
- [ ] Run it, confirm it FAILS for the right reason
- [ ] Write minimal code to pass
- [ ] Run it, confirm it PASSES
- [ ] Commit (`feat(20261212214926-dotenv): AC-001 AC-006 AC-012 load and persist .env files`)

### Task 3: Workspace env state (provider + loader)

**Files:** Modify `src/components/workspace/workspace-context.tsx`, `src/components/workspace/workspace-loader.tsx`; Test: create `src/components/workspace/__tests__/workspace-dotenv.test.tsx`.

**Interfaces:**

- Consumes: `effectiveEnv`, `serializeDotenv`, `parseDotenv` (Task 1); `WorkspaceFs.writeEnv` (Task 2).
- Produces (on `WorkspaceContextValue`):
  - `rootEnvText: string | null` (`null` when the provider has no `onRootEnvSave`, i.e. no workspace).
  - `saveRootEnv: (text: string) => Promise<boolean>`: calls `onRootEnvSave`; ok -> sets `rootEnvText`, `log.info("workspace: dotenv save scope=root keys=<parseDotenv(text).size>")`, `true`; error -> `logError("workspace: dotenv save failed scope=root", error)`, `toast.error("Failed to save .env")`, `false`.
  - `envFor: (databaseId: string) => EnvMap` (`effectiveEnv(tree, rootEnvText ?? "", databaseId)`).
  - `setFolderEnv: (folderId: string, rows: Variable[]) => void`: `dotenv = serializeDotenv(rows)`, `""` -> field removed; line `workspace: dotenv save scope=folder folder_id=<id> keys=<n>` at `info` when the key count changes, else `debug` (same rule as `setDatabaseVariables`, lines 1464-1474).
  - `OpenNode = DatabaseNode | TableNode | FolderNode`; `indexNodes` indexes folders; `removeNodes` closes the tabs of removed folders (the folder and nested folders) as well as databases.
  - Provider props `rootEnvText?: string`, `onRootEnvSave?: (text: string) => Promise<WriteResult>`; loader passes `read.files[".env"] ?? ""` and `(text) => fs.writeEnv(workspacePath ?? "", text)` on both loaded branches (also the read-error branch); the empty (no path) branch passes neither.
- Tests: TC-003 through the provider (`envFor`), TC-020/TC-021 provider part (save ok, save fails), TC-025 restore (folder id in `initialOpenTabIds` resolves to `activeNode`), TC-026 tab part (deleting an open folder closes its tab), TC-013 + TC-027 provider part.

- [ ] Write the failing test
- [ ] Run it, confirm it FAILS for the right reason
- [ ] Write minimal code to pass
- [ ] Run it, confirm it PASSES
- [ ] Commit (`feat(20261212214926-dotenv): AC-002 AC-010 AC-011 AC-013 workspace env state`)

### Task 4: Connect and backup resolve tokens; Port input

**Files:** Create `src/components/workspace/resolve-for-command.ts`; Modify `src/components/workspace/use-connection.ts`, `src/components/workspace/tree-row.tsx` (`runBackup`), `src/components/workspace/settings-tab.tsx`; Test: create `src/components/workspace/__tests__/connect-dotenv.test.tsx`, modify `backup-action.test.tsx`, `settings-tab.test.tsx`.

**Interfaces:**

- Consumes: `resolveConnection` (Task 1); `envFor` (Task 3).
- Produces:
  - `resolveForCommand(config: ConnectionConfig, env: EnvMap, area: "tree: connect" | "backup:", databaseId: string): ConnectionConfig | null`: missing -> `toast.warning("Undefined .env key(s): K1, K2", { duration: Infinity })` + `log.warn("<area> blocked missing_env=<n> database_id=<id>")`; port -> `toast.warning("Port must resolve to a number from 1 to 65535", { duration: Infinity })` + `log.warn("<area> blocked invalid_port database_id=<id>")`.
  - `connect(id, config)`: after the dedup guard, resolve; `null` -> `setConnectionStatus(id, "error")`, return (no `inFlightConnects` entry, no `connectDatabase`); else `connectDatabase(id, resolved)`; on success `setConnection(id, config)` and `updateDatabaseConfig(id, config)` keep the UNRESOLVED `config`.
  - `runBackup`: resolve first; `null` -> return before `backup: start`, `estimateBackupRows` and the save dialog; the resolved config goes to `estimateBackupRows` and `backupDatabase`.
  - Settings tab: `ConnectionForm.port: number | string`; Port `onChange`: text matching `^\d*$` -> `Number(text) || 0` (today's behavior), else the text; `changeEngine` replaces the port only when `typeof current.port === "number" && DEFAULT_PORTS.has(current.port)`; `isConnectable` unchanged (it never checks the port).
- Tests: TC-005, TC-006, TC-007 (Connect button, row expand, row context menu, quick open/palette), TC-008, TC-009, TC-010, TC-011 (UI: `invalid_port` line and toast), TC-012, TC-013 (no resolved value in `updateDatabaseConfig` -> serialized tree), TC-014, TC-027.

- [ ] Write the failing test
- [ ] Run it, confirm it FAILS for the right reason
- [ ] Write minimal code to pass
- [ ] Run it, confirm it PASSES
- [ ] Commit (`feat(20261212214926-dotenv): AC-003 AC-004 AC-005 AC-006 AC-013 resolve .env tokens at connect and backup`)

### Task 5: Run substitution and editor tokens

**Files:** Modify `src/components/workspace/sql-tab.tsx`, `src/components/workspace/sql-editor.tsx`; Test: create `src/components/workspace/__tests__/env-run.test.tsx`, `env-token-editor.test.tsx`; modify `query-variables-run.test.tsx` only where the History text or log line shape changes.

**Interfaces:**

- Consumes: `substituteTokens`, `describeMissing` (Task 1); `ENV_TOKEN`, `envKeyOf` (Task 1); `envFor` (Task 3).
- Produces:
  - `SqlTab` passes `env={envFor(activeNode.id)}` to `SqlPane`; `SqlPane` prop `env: EnvMap`; `submit` calls `substituteTokens(raw, variables, env)` where `substituteVariables` is called today (line 549); block: `log.warn("sql: run blocked missing_vars=<n> missing_env=<m> database_id=<id>")`, `toast.warning(describeMissing(...), { duration: Infinity })`, History entry `message` = the same text.
  - `SqlEditor` prop `env?: EnvMap` (full editor only, like `variables`); `makeEnvHighlighter(env)` uses `cm-purequery-variable` / `cm-purequery-variable-undefined`; `makeEnvHover(env)`; exported `envTooltipDom(key: string, env: EnvMap): HTMLElement` (defined: key, value, `from <source>`, Copy button; undefined: note `undefined .env key "K"`); `envCompletionSource(env): CompletionSource` (`matchBefore(/\{\{\s*[A-Za-z0-9_.]*$/)`, label `process.env.<KEY>`, `type: "variable"`, `detail` = source, `apply` adds `}}` unless present, `validFor: /^[A-Za-z0-9_.]*$/`) added next to `variableCompletionSource` in both SQL and Mongo branches of `buildSqlLanguage`; the extensions memo key includes the env entries.
- Tests: TC-015, TC-016 (through Run), TC-017, TC-018, TC-019 (`envTooltipDom` directly, like `variable-tooltip.test.tsx`; highlight classes like `variable-highlight.test.tsx`; completion via the source).

- [ ] Write the failing test
- [ ] Run it, confirm it FAILS for the right reason
- [ ] Write minimal code to pass
- [ ] Run it, confirm it PASSES
- [ ] Commit (`feat(20261212214926-dotenv): AC-007 AC-008 AC-009 .env tokens in the editor and on Run`)

### Task 6: Shared key/value grid + Settings root `.env` grid

**Files:** Create `src/components/workspace/key-value-grid.tsx`, `src/components/settings/env-section.tsx`; Modify `src/components/workspace/variables-tab.tsx`, `src/components/workspace/settings-view.tsx`; Test: create `src/components/settings/__tests__/env-section.test.tsx`; `variables-tab.test.tsx` stays green unchanged.

**Interfaces:**

- Consumes: `dotenvRows`, `serializeDotenv` (Task 1); `rootEnvText`, `saveRootEnv` (Task 3).
- Produces:
  - `KeyValueGrid({ initialRows, keyLabel, onChange }: { initialRows: Variable[]; keyLabel: "name" | "key"; onChange: (rows: Variable[]) => void })`: the `VariablesGrid` body moved as is (draft seeded once, `draftRef`, trailing blank row, `Remove <name>` button, `onChange` gets blank-key-dropped rows); input labels `<keyLabel> <n>` / `value <n>`, placeholders `keyLabel` / `value`. Callers remount it with `key`.
  - `VariablesTab` -> `<KeyValueGrid key={node.id} initialRows={node.variables} keyLabel="name" onChange={(rows) => setDatabaseVariables(node.id, rows)} />`.
  - `EnvSection()`: `null` when `rootEnvText === null`; `<section>` with `<h2>Workspace .env</h2>`, one muted line `Root KEY=value pairs; referenced as {{process.env.KEY}}.`, `<KeyValueGrid keyLabel="key">` seeded by `dotenvRows(rootEnvText)` into local `rows`, a `Save` button disabled while `serializeDotenv(rows) === serializeDotenv(dotenvRows(rootEnvText))` or a save is pending; click -> `saveRootEnv(serializeDotenv(rows))`. Section markup follows `RowLimitSection` (`flex flex-col gap-1`, `text-lg font-medium`).
  - `SettingsView` renders `<EnvSection />` after `<RowLimitSection />`.
- Tests: TC-020, TC-021, TC-022 (render `SettingsView` inside `WorkspaceProvider` with `rootEnvText` + a mocked `onRootEnvSave`; no-workspace case without them).

- [ ] Write the failing test
- [ ] Run it, confirm it FAILS for the right reason
- [ ] Write minimal code to pass
- [ ] Run it, confirm it PASSES
- [ ] Commit (`feat(20261212214926-dotenv): AC-010 root .env grid in Settings`)

### Task 7: Folder content tab with `Env`

**Files:** Create `src/components/workspace/folder-card.tsx`; Modify `src/components/workspace/content.tsx`, `src/components/workspace/content-header.tsx`, `src/components/workspace/tree-row.tsx` (folder menu), `src/components/workspace/workspace-layout.tsx` (line 154); Test: create `src/components/workspace/__tests__/folder-env-tab.test.tsx`; modify `sidebar-context-menus.test.tsx` if it asserts the exact folder menu item list.

**Interfaces:**

- Consumes: `KeyValueGrid` (Task 6); `setFolderEnv`, folder `OpenNode` (Task 3); `dotenvRows` (Task 1).
- Produces:
  - Folder row menu: `Edit .env` (own group after `New folder`) -> `openNode(node.id)` (logs `tab: open node_id=<id>`).
  - `FolderCard()`: `TabBar ariaLabel="Folder sections"` with one active `Tab` `Env`, then `ScrollArea` with `<KeyValueGrid key={folder.id} initialRows={dotenvRows(folder.dotenv ?? "")} keyLabel="key" onChange={(rows) => setFolderEnv(folder.id, rows)} />`.
  - `ActiveCard`: `activeNode.kind === "folder"` -> `<FolderCard />` (before the table branch).
  - Tab icon: `Folder` (lucide) for a folder tab.
  - Quick open: `quickOpenTarget(node?.kind === "folder" ? null : node, ...)` so a folder is still revealed, not opened.
- Tests: TC-023, TC-024, TC-025 (split: both panes render the folder card), TC-026 (UI rename/move/delete through the provider + in-memory fs).

- [ ] Write the failing test
- [ ] Run it, confirm it FAILS for the right reason
- [ ] Write minimal code to pass
- [ ] Run it, confirm it PASSES
- [ ] Commit (`feat(20261212214926-dotenv): AC-011 AC-012 folder Env tab`)

### Task 8: Logging audit and docs

**Files:** Test: create `src/components/workspace/__tests__/dotenv-logging.test.tsx` (log capture via `src/test/log-capture.ts`); Modify `README.md` (`## Features`, lines 41-66), `CLAUDE.md` (UI rules list: new bullet), `docs/adr.md` (append one row), `docs/features/20261212214926-dotenv/plan.md` (traceability if the plan changes).

**Interfaces:**

- Consumes: everything above.
- Produces:
  - TC-028: one test drives connect, blocked connect, invalid port, Run, blocked Run, root save and folder edit with the value `S3CR3T` and asserts no captured line contains it.
  - `README.md`: `.env` feature bullet (`{{process.env.KEY}}` in connection fields and the editor, root + per-folder, nearest wins, gitignore the file).
  - `CLAUDE.md`: gotcha bullet: tokens resolve in the frontend at `connect()`/`runBackup`/Run (`resolveForCommand`, `substituteTokens`); the tree, `connections` and `.db.json` always keep the unresolved text; Rust never sees a token; `.env` lines log counts only.
  - `docs/adr.md`: row `2026-12-12`: `.env` namespace, root + folder files, frontend-only resolution, block on undefined key, string port on disk.
- Tests: TC-028; TC-029 is a review against the shipped code.

- [ ] Write the failing test
- [ ] Run it, confirm it FAILS for the right reason
- [ ] Write minimal code to pass
- [ ] Run it, confirm it PASSES
- [ ] Commit (`docs(20261212214926-dotenv): AC-014 AC-015 logging audit and docs`)

Execution order: 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 -> 8 (4 and 5 both need 3 only; 7 needs 6). Run the full Vitest, lint, typecheck and `npm run tauri:fast` after Task 8.

### 3. Cross-cutting notes

- Approach: port the purerequest model (raw `dotenv` text on `FolderNode`, root text beside the tree, `WorkspaceFs.writeEnv`, `.env` read with the workspace) and resolve in the frontend at three seams: `connect()`, `runBackup`, `submit`. Each seam calls one deep function (`resolveConnection` / `substituteTokens`) so the 12-field and single-pass rules live in one place.
- Design: `pz-codebase-design` vocabulary: `dotenv.ts` + `env-tokens.ts` are the deep modules (small interface, all parse/fold/resolve rules inside, tested without React); `envFor` is the one seam between the tree and every consumer; `KeyValueGrid` gives the Variables tab, the folder `Env` tab and the Settings grid one implementation.
- Root grid vs folder grid: same `KeyValueGrid`; the folder grid saves on each edit (Variables behavior), the root grid buffers rows and saves on `Save` (purerequest buffers the root grid and saves on Cmd+S; purequery has no save seam, so a button).
- Comments: a file is kept byte for byte until its first grid save (serialize writes the stored text; `planReconcile` skips unchanged files); a grid save writes `KEY=value` lines only.
- Edge cases: duplicate key in a file keeps the last value at the first key position in the grid; a key with spaces inside is kept (parse trims ends only) but never matches a token (`[A-Za-z0-9_]+`); a folder without `folder.json` (derived id) never loads or writes a `.env`; a numeric port `0` keeps today's behavior (only string ports are range-checked); an open connection keeps its resolved values until disconnect (Rust pool), the next connect re-resolves from `connections` (unresolved).
- Tests: >=1 per AC; pure rules in `src/lib/workspace/__tests__`; UI and seams in `src/components/workspace/__tests__` with `src/test/tauri-mock.ts`; TC-029 is a review.

## Infrastructure Prerequisites

| Category | Requirement | Status / how confirmed |
| --- | --- | --- |
| Env vars | None new | N/A |
| Registry images | None | N/A |
| Cloud quotas | None | N/A |
| Network | None (local files only) | N/A |
| CI | No workflow change; Vitest, lint and typecheck as today | N/A |
| Secrets | None for build or tests; tests use in-memory files and fake values | N/A |
| DB migrations | None; `.db.json` change is additive (string port only when a token is typed) | N/A |
| Dependencies | None new: `@tauri-apps/plugin-fs` `mkdir`/`writeTextFile`/`readTextFile` (already imported, `tauri-fs.ts:1-7`), lucide `Folder` | Confirmed: `package.json:41` `@tauri-apps/plugin-fs ^2.5.1`, `src-tauri/Cargo.toml:26` `tauri-plugin-fs = "2"` |
| Tauri fs permission for `<root>/.env` | Read and write a dotfile under the workspace root | Confirmed: `src-tauri/capabilities/default.json` grants `fs:allow-read-text-file`, `fs:allow-write-text-file`, `fs:allow-mkdir`, `fs:allow-remove` with scope `$HOME/**`; the `$HOME/**` glob matches `.env` only with `requireLiteralLeadingDot: false` (purerequest `src-tauri/tauri.conf.json:26-28`), added in Task 2 |

## Risks

- Folder ids join `nodesById`, so code that assumed database-or-table could now see a folder: every consumer narrows on `kind` (checked: `content.tsx`, `content-header.tsx`, `workspace-layout.tsx`, `table-card.tsx`, `command-palette.tsx`, `*-tab.tsx`); quick open gets an explicit folder guard; full suite + typecheck after Task 3.
- A resolved secret leaks into `.db.json` through `updateDatabaseConfig` or `connections`: both keep the unresolved config (Task 4), TC-013 and TC-014 assert the written files.
- A stray `.env` in a non-folder directory creates a phantom folder or gets deleted: `buildLevel` ignores `.env` paths for sub-directories, `planReconcile` removes a `.env` only next to a removed `folder.json` (TC-002, TC-026).
- `writeWorkspace` and `writeEnv` race on a fresh root: both run on the one Tauri write queue.
- In-memory fs now reconciles instead of replacing the map: an existing in-memory test that expects a removed unmanaged file fails; fix the expectation only if it relied on the old replace.
- Root `.env` grid save drops comments: stated in AC-010; the file stays untouched until Save.
- Env values sit in memory (provider state, editor hover, completion detail, History of the resolved statement): accepted, the same as `{{name}}` variables today; never logged (TC-028).
- `requireLiteralLeadingDot: false` widens the fs scope to all dotfiles under `$HOME`: same setting as purerequest; scope root unchanged.

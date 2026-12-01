# Plan - Delta updates via bsdiff patch

Spec: [spec.md](spec.md). Branch `20261201095927-delta-update`.

Coverage threshold: none.

### 1. File Structure

| File | Change | Responsibility |
| --- | --- | --- |
| `src-tauri/patchgen/Cargo.toml` | Create | Standalone CI tool crate with an empty `[workspace]` (not in the app build): `qbsdiff = "1"`, `serde` (derive), `serde_json = "1"`, `sha2 = "0.10"`; dev `tempfile = "3"` |
| `src-tauri/patchgen/Cargo.lock` | Create (generated) | Pins the tool deps for CI |
| `src-tauri/patchgen/src/main.rs` | Create | Read both `latest.json`, pair artifacts by platform key, write patches + `deltas.json` |
| `src-tauri/patchgen/tests/patchgen_cli.rs` | Create | TC-001..TC-004 against the built binary (`CARGO_BIN_EXE_patchgen`) with `purequery_*` fixture names |
| `src-tauri/.gitignore` | Modify (append after line 7) | `/patchgen/target/` |
| `.github/workflows/release.yml` | Modify (append job after line 64) | `deltas` job: pick B, skip when B has no `latest.json`, download, run `patchgen`, upload into the draft N |
| `src-tauri/Cargo.toml` | Modify (`[dependencies]` after line 42; new `[dev-dependencies]` table) | Add `qbsdiff = "1"`, `sha2 = "0.10"`, `minisign-verify = "0.2"`, `base64 = "0.22"`, `reqwest = { version = "0.13", default-features = false, features = ["rustls-no-provider"] }`, `rustls = { version = "0.23", default-features = false, features = ["ring"] }`; dev `wiremock = "0.6"`, `tempfile = "3"` |
| `src-tauri/src/delta_update.rs` | Create | Manifest + entry pick, patch base cache, sha256, bspatch, minisign verify, delta HTTP client, `obtain_artifact`, `cache_then_install`, log wrappers, the two commands; `#[cfg(test)]` capture logger + tests |
| `src-tauri/test-fixtures/delta/` | Create | `artifact-old.bin`, `artifact-new.bin`, `artifact-new.bin.sig`, `artifact-new.bin.other.sig`, `test.pub`, `other.pub`, copied byte-for-byte from purerequest `20261201032536-delta-update` (no private key in either repo) |
| `src-tauri/src/lib.rs` | Modify (module list lines 1-6, `generate_handler!` lines 634-654) | `mod delta_update;`; register `delta_update::update_check`, `delta_update::update_install` |
| `src/lib/updater/update-logging.ts` | Modify (whole file, 47 lines) | `withUpdateLogging` wraps pureui `UpdateController` instead of `UpdateControllerDeps`; same `update: ` lines |
| `src/lib/updater/__tests__/update-logging.test.ts` | Modify (fixture lines 22-33; add one test) | Fixture becomes an `UpdateController`; assertions unchanged; new once-per-action test |
| `src/lib/updater/delta-controller.ts` | Create | pureui `UpdateController` over the two commands + `update-progress` events; `percentOf`; in-progress guard |
| `src/lib/updater/update-controller-for-env.ts` | Create | `createUpdateControllerForEnv` moved out of `__root.tsx`: Tauri host -> logged delta controller, else noop |
| `src/routes/__root.tsx` | Modify (imports lines 1-22, factory lines 34-40) | Import the factory; drop the imports that move with it (`createNoopUpdateController`, `createUpdateController`, `relaunch`, `check`, `withUpdateLogging`); `isTauri` stays for the window controller |
| `src/lib/updater/__tests__/delta-controller.test.ts` | Create | TC-015, TC-016 |
| `src/lib/updater/__tests__/update-controller-for-env.test.ts` | Create | TC-017 |
| `README.md` | Modify (`## Releases & auto-update`, lines 67-83) | AC-014 paragraph after line 76 |
| `docs/learnings.md` | Modify (line 82 wording + append) | Line 82: controller now calls the Rust `update_check`/`update_install` commands, not plugin `check()`; append the two AC-014 gotchas |
| `docs/adr.md` | Modify (append row after line 71) | `deltas.json` contract keyed by artifact file name |
| `docs/features/20261201095927-delta-update/spec.md`, `plan.md` | Create | Repo feature-folder convention; condensed from this task file, no private paths |

### 2. Tasks

### Task 1: patchgen + Release `deltas` job

**Files:** Create `src-tauri/patchgen/Cargo.toml`, `src-tauri/patchgen/Cargo.lock`, `src-tauri/patchgen/src/main.rs`, `src-tauri/patchgen/tests/patchgen_cli.rs`; Modify `src-tauri/.gitignore`, `.github/workflows/release.yml` (append after line 64).

**Interfaces:**

- Consumes: `<dir>/latest.json` as `tauri-action` writes it: `{ version, platforms: { <key>: { url, signature } } }`.
- Produces:
  - CLI `patchgen --old <dir> --new <dir> --out <dir>`; exit 0 with no output files when `<old>/latest.json` is missing or no key is shared; non-zero when `<new>/latest.json` or a listed artifact file is missing.
  - `deltas.json`: `{ "version": "<N>", "patches": [ { "from_version", "to_version", "artifact", "platforms": ["<key>", ...], "patch", "sha256", "artifact_sha256" } ] }` (`artifact` = last URL path segment of the new artifact; `patch` = `<artifact>.from-<B>.patch`; `platforms` sorted).
  - One stdout line per patch: `patch=<patch> from=<B> to=<N> patch_bytes=<n> artifact_bytes=<n> platforms=<k1,k2>` (TC-020 copies the sizes from it).
  - Internal: `fn artifact_name(url: &str) -> String`, `fn pairs(old: &Latest, new: &Latest) -> Vec<Pair>` with `Pair { artifact: String, base: String, platforms: Vec<String> }`, `fn run(args: &Args) -> std::io::Result<Option<DeltaManifest>>`.
- Job `deltas`: `needs: build`, `if: ${{ !cancelled() }}`, `runs-on: ubuntu-latest`, `timeout-minutes: 30`, env `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`, `GH_REPO: ${{ github.repository }}`, `TAG: ${{ github.event.inputs.tag }}`; steps:
  - `actions/checkout@v4`.
  - `Pick base release` (id `base`): `BASE=$(gh release list --exclude-drafts --exclude-pre-releases --limit 50 --json tagName --jq '.[].tagName' | grep -vx "$TAG" | head -n 1 || true)`; when `BASE` is non-empty and `gh release view "$BASE" --json assets --jq '.assets[].name' | grep -qx latest.json` fails, echo `base $BASE has no latest.json` and clear `BASE`; write `tag=$BASE` to `$GITHUB_OUTPUT`.
  - When `steps.base.outputs.tag != ''`: `gh release download "<B>" --dir old`, `gh release download "$TAG" --dir new`, `dtolnay/rust-toolchain@stable`, `cargo run --release --manifest-path src-tauri/patchgen/Cargo.toml -- --old old --new new --out deltas`, then `gh release upload "$TAG" deltas/* --clobber` only if `deltas/deltas.json` exists, else `echo "no patches generated"`.
  - The `build` job is not changed.


### Task 2: Delta primitives (manifest, entry pick, cache, verify)

**Files:** Create `src-tauri/src/delta_update.rs` (primitives + tests), `src-tauri/test-fixtures/delta/*`; Modify `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs` (add `mod delta_update;` only).

**Interfaces:**

- Consumes: `deltas.json` shape from Task 1.
- Produces (`pub(crate)` in `delta_update`):
  - `const MANIFEST_FILE: &str = "deltas.json"`, `const EVENT_PROGRESS: &str = "update-progress"`
  - `struct DeltaEntry { from_version: String, to_version: String, artifact: String, platforms: Vec<String>, patch: String, sha256: String, artifact_sha256: String }` (serde)
  - `struct DeltaManifest { version: String, patches: Vec<DeltaEntry> }`; `fn from_json(bytes: &[u8]) -> Result<Self, String>`; `fn select(&self, offered: &str, running: &str, artifact: &str) -> Option<&DeltaEntry>` (needs `version == offered`, `from_version == running`, `to_version == offered`, `artifact == artifact`)
  - `struct CacheLayout`; `fn new(dir: impl Into<PathBuf>) -> Self`; `fn base(&self, version: &str) -> Option<Vec<u8>>`; `fn store(&self, version: &str, bytes: &[u8]) -> std::io::Result<()>` (removes `version`, writes `artifact.bin`, then writes `version`)
  - `fn sha256_hex(bytes: &[u8]) -> String`, `fn apply_patch(base: &[u8], patch: &[u8]) -> Result<Vec<u8>, String>`, `fn verify_artifact(bytes: &[u8], signature: &str, pubkey: &str) -> Result<(), String>` (error text never holds the signature or key), `fn sibling_url(url: &str, name: &str) -> String`, `fn artifact_name(url: &str) -> String`
- Fixtures: the six files are copied byte for byte from the purerequest delta-update branch (`src-tauri/test-fixtures/delta/`).


### Task 3: Delta runtime and commands

**Files:** Modify `src-tauri/src/delta_update.rs` (runtime + tests), `src-tauri/src/lib.rs` (`generate_handler!` lines 634-654).

**Interfaces:**

- Consumes: Task 2 primitives; `tauri_plugin_updater::UpdaterExt`, `Update { current_version, version, download_url, signature }`, `Update::download(on_chunk, on_finish)`, `Update::install(bytes)` (2.10.1 `updater.rs:602-723`).
- Produces:
  - `fn delta_client(read_timeout: Duration) -> Result<reqwest::Client, String>`: installs `rustls::crypto::ring::default_provider()` when `CryptoProvider::get_default()` is none (same guard as `updater.rs:446`), user agent `purequery-updater`, connect timeout 30 s, the given read timeout; production passes `READ_TIMEOUT = 60 s`
  - `struct UpdateOffer { running: String, offered: String, download_url: String, signature: String }`
  - `async fn obtain_artifact<F, Fut>(offer: &UpdateOffer, pubkey: &str, cache: &CacheLayout, client: &reqwest::Client, progress: &(dyn Fn(u64, Option<u64>) + Send + Sync), full: F) -> Result<Vec<u8>, String> where F: FnOnce() -> Fut, Fut: Future<Output = Result<Vec<u8>, String>>`: delta first, `full()` on every miss or error; patch apply in `spawn_blocking`
  - `fn cache_then_install(cache: &CacheLayout, version: &str, bytes: Vec<u8>, install: impl FnOnce(Vec<u8>) -> Result<(), String>) -> Result<(), String>`: cache write failure -> `warn`, install still runs
  - `async fn logged_install<Fut: Future<Output = Result<(), String>>>(install: Fut) -> Result<(), String>`: `install requested` before awaiting, then `install done` or `install error`
  - `fn log_lookup(result: &Result<Option<String>, String>)` (offered version or none)
  - `#[tauri::command] async fn update_check(app: tauri::AppHandle) -> Result<Option<UpdateSummary>, String>`, `UpdateSummary { version: String }`
  - `#[tauri::command] async fn update_install(app: tauri::AppHandle) -> Result<(), String>` = `logged_install(install_update(&app))`; `install_update` re-checks, builds `UpdateOffer`, runs `obtain_artifact` (full = `update.download` with cumulative progress) and `cache_then_install` (install = `update.install`)
  - Event `update-progress` payload `{ downloaded: u64, total: Option<u64> }`
  - Log lines (`update: ` prefix, whitespace-free `key=value`, free error text only after a trailing `: `, as the `db: ... failed (<ms>ms): <error>` lines do):
    - `update_check`: `update: lookup result=available version=<v>` / `update: lookup result=none` (info), `update: lookup failed: <e>` (error)
    - `update_install`: `update: install requested` (info), `update: install offer running=<r> offered=<o> artifact=<name>` (info), `update: delta from=<r> to=<o> patch_bytes=<n> artifact_bytes=<n>` (info), `update: delta skipped reason=<miss> running=<r> offered=<o>` (info; `no_base`, `manifest_missing status=404`, `manifest_version version=<m>`, `no_entry artifact=<name>`), `update: delta failed reason=<err> running=<r> offered=<o>: <e>` (warn; `manifest_status status=<n>`, `manifest_unreachable`, `manifest_invalid`, `patch_download` incl. read timeout, `patch_sha256`, `patch_apply`, `artifact_sha256`, `signature`), `update: full download bytes=<n> offered=<o>` (info), `update: full download failed offered=<o>: <e>` (error), `update: cache write failed version=<v>: <e>` (warn), `update: installer run version=<v> bytes=<n>` (info), `update: install done` (info), `update: install error: <e>` (error)
    - No Rust line starts with today's TS lines (`update: check`, `update: none`, `update: available`, `update: install start`, `update: install failed`, `update: relaunch`), so AC-013 "once per action" holds.
- Tests: `#[cfg(test)]` capture logger in `delta_update::tests` (`log::set_logger` once via `OnceLock`, `set_max_level(Trace)`; no other crate test installs a logger); each test filters records by a unique version string because tests share the logger; `wiremock` serves `deltas.json` and the patch; TC-011 uses a hand-rolled `tokio::net::TcpListener` that answers `deltas.json` in full and sends only `HTTP/1.1 200` headers (`Content-Length: 1000`) for the patch, with `delta_client(Duration::from_millis(300))`; counting `full` and `install` closures; `tempfile` cache dirs.


### Task 4: Frontend delta controller and wiring

**Files:** Create `src/lib/updater/delta-controller.ts`, `src/lib/updater/update-controller-for-env.ts`, `src/lib/updater/__tests__/delta-controller.test.ts`, `src/lib/updater/__tests__/update-controller-for-env.test.ts`; Modify `src/lib/updater/update-logging.ts`, `src/lib/updater/__tests__/update-logging.test.ts`, `src/routes/__root.tsx` (lines 1-22, 34-40).

**Interfaces:**

- Consumes: Task 3 commands `update_check` -> `{ version: string } | null`, `update_install` -> `void`, event `update-progress`; pureui 0.19.0 `UpdateController`, `UpdateInfo`, `createNoopUpdateController`; `log`, `logError` from `@/lib/logging/log`.
- Produces:
  - `type UpdateProgress = { downloaded: number; total: number | null }`
  - `type DeltaUpdateDeps = { check: () => Promise<{ version: string } | null>; install: () => Promise<void>; relaunch: () => Promise<void>; listenProgress: (onProgress: (p: UpdateProgress) => void) => Promise<() => void> }`
  - `function percentOf(p: UpdateProgress): number` (whole number, clamped 0..100, 0 when `total` is null or <= 0)
  - `function createDeltaUpdateController(deps: DeltaUpdateDeps): UpdateController`: one in-flight flag per controller (shared by toast and Settings); a second `downloadAndInstall` while one runs writes `log.warn("update: install rejected reason=in_progress version=<v>")` and rejects `new Error("update already in progress")`; unlisten in `finally`
  - `function withUpdateLogging(controller: UpdateController): UpdateController`: same lines as today: `update: check`, `update: none`, `update: available version=<v>`, `logError("update: check failed", e)`, `update: install start version=<v>`, `logError("update: install failed", e)`, `update: relaunch`
  - `function createUpdateControllerForEnv(): UpdateController`: `isTauri()` -> `withUpdateLogging(createDeltaUpdateController({ check: () => invoke("update_check"), install: () => invoke("update_install"), relaunch, listenProgress: (cb) => listen<UpdateProgress>("update-progress", (e) => cb(e.payload)) }))`, else `createNoopUpdateController()`
- Tests mock the log module with `createLogModuleMock` from `@/test/log-capture` (repo `CLAUDE.md` `## Logging (mandatory)`), not a hand-rolled `vi.hoisted` mock; TC-017 mocks `@tauri-apps/api/core` (`isTauri` -> false, `invoke` spy).


### Task 5: Docs

**Files:** Modify `README.md` (lines 67-83), `docs/learnings.md` (line 82 + append), `docs/adr.md` (append row); Create `docs/features/20261201095927-delta-update/spec.md`, `plan.md`.

**Interfaces:**

- Consumes: behavior of Tasks 1-4.
- Produces: README paragraph (CI publishes patches + `deltas.json` into the draft, full-download fallback, first delta on the second in-app update); learnings: `Update.target` is `{os}-{arch}` for every installer kind (`updater.rs:1316`, `get_urls` line 575) and v2 updater artifacts keep installer names with a versionless macOS tarball; ADR row for the `deltas.json` contract.


### 3. Cross-cutting notes

- Approach: port purerequest `20261201032536-delta-update` (fixed pureplayer `4f2e237`): Rust owns check, delta, verify, cache and install; the frontend adapts two commands to the unchanged pureui `UpdateController` port. purequery deltas: `update: ` lines, error text after `: `, `reqwest` 0.13 `rustls-no-provider` (the updater's own set, no TLS feature change), stall test via `delta_client` read-timeout seam, `deltas` job also skips the download when B has no `latest.json` (TC-005).
- Design: `obtain_artifact` is the deep module (one call hides manifest fetch, entry pick, patch, hashes, signature and fallback); seams are the injected `client`, `full` download, `progress` sink and `install` closure, so tests need no `AppHandle` and no `Update`.
- Manifest and patch URLs are siblings of the resolved artifact URL (`.../releases/download/v<N>/`), so they always belong to the offered release.
- Edge cases: `deltas.json` absent between publish and upload (TC-022) is an `info` miss; one new artifact whose keys map to different base files in B gets the base of its first key (sorted) and only the keys that agree; GitHub asset redirects are followed by `reqwest` by default; on fallback after a partial patch download the percent restarts at 0; a check during an install is allowed (only install is guarded).
- Tests: >=1 per AC; TC-001..TC-004 in patchgen; TC-006..TC-014 and Rust TC-018 in `delta_update`; TC-015..TC-017 and TS TC-018 in Vitest; TC-005 and TC-019 are reviews; TC-020..TC-022 are manual after the first releases with this feature.

## Risks

- bsdiff of the 89.4 MB AppImage is slow or memory-heavy in CI: `timeout-minutes: 30` on the job; the draft release is not blocked; TC-020 records sizes.
- Patch apply holds base, patch and result in RAM (about 3 x 89 MB on AppImage): accepted for a desktop app; apply runs in `spawn_blocking`.
- Patch base copy costs disk (up to 89 MB) in `<app_data_dir>/updates/`: one copy only (AC-009).
- User publishes the draft before the `deltas` job uploads: `info` miss and full download (TC-022).
- Small or no saving on NSIS, MSI, deb, rpm and tarball: accepted; AppImage is the target.
- A delta path bug installs a wrong binary: patch sha256, artifact sha256 and minisign signature checks run before `install`.
- Nested `src-tauri/patchgen/target/` triggers `tauri dev` rebuilds: run patchgen tests only when `tauri dev` is stopped.
- `delta_client` build failure, missing pubkey or `app_data_dir` stops the install without fallback (same as purerequest): the plugin's own download needs the same pubkey, so the full path would fail too.
- Rust log tests share one global logger with parallel tests: each test filters on its own version marker.

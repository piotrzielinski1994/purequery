# Delta updates via bsdiff patch

Port of pureplayer [4f2e237](https://github.com/piotrzielinski1994/pureplayer/commit/4f2e237 "feat(updater): download a bsdiff patch instead of the whole bundle") through the fixed purerequest port. Plan: [plan.md](plan.md).

## Summary

- What: the `Release` workflow publishes a delta patch per updater artifact from the base release plus a delta manifest; the app applies the matching patch to its patch base, verifies the result, and installs it; every miss falls back to the full download.
- Why: today every in-app update downloads the whole updater artifact, even when only the app binary changed.
- Existing pieces kept: `tauri-plugin-updater` 2.10.1 (`Cargo.lock`), `plugins.updater` pubkey and `releases/latest/download/latest.json` endpoint in `src-tauri/tauri.conf.json`, `createUpdaterArtifacts: true`, `@pziel/pureui` 0.19.0 `UpdateController` / `UpdateChecker` / `UpdatesSection` (same contract as purerequest's 0.18.0), `withUpdateLogging` (`src/lib/updater/update-logging.ts`), `createSonnerUpdateToastSink`, wiring in `src/routes/__root.tsx` (backlog Area says `src/app/providers.tsx`; that file exists but holds no updater code).
- Differences from purerequest: log lines use the `update: ` area prefix of `CLAUDE.md` `## Logging (mandatory)` (not `[update]`); `release.yml` always creates a draft (`releaseDraft: true`, `prerelease: false`, no `decide` job), so the `deltas` job uploads into the draft before the user publishes it.
- Seam difference: purequery `withUpdateLogging` wraps pureui `UpdateControllerDeps` (plugin `Update` with `Started`/`Progress`/`Finished` events), while purerequest's wraps the finished `UpdateController`.
- Reference defect fixed (as in purerequest): pureplayer `patchgen` matches only v1 names and keys entries by `Update.target`; this port pairs artifacts by `latest.json` platform key and picks the entry by the resolved artifact file name.
- Finding: `v0.1.0` (the only release, tag at `f2c893d`, 2026-07-19) predates the updater (`59bf76b`, 2026-07-21): it has no `latest.json` and no `.sig`, so the updater endpoint returns 404 today and no install can update in-app. `tauri.conf.json` and `Cargo.toml` are still `0.1.0`.
- First saving: release R1 (first with updater + this feature) gets no patches (its base `v0.1.0` has no `latest.json`, AC-002); R2 gets patches from R1, but an R1 install has no patch base yet, so R1 -> R2 is a full download that seeds the cache; the first delta download is R2 -> R3.
- Value is low (backlog Impact/Effort low / high); built on user request.

### Artifact sizes (`v0.1.0`, `gh release view`, 2026-12-01)

`v0.1.0` has no `latest.json`; platform keys below are the Tauri v2 keys purerequest `v0.1.2` `latest.json` lists for the same `tauri-action` setup and `bundle.targets: "all"`. v2 updater artifacts are the installers themselves.

| Platform key(s) in `latest.json` | Updater artifact | Bytes | purerequest v0.1.2 |
| --- | --- | --- | --- |
| `windows-x86_64-nsis` | `purequery_0.1.0_x64-setup.exe` | 7,599,701 (7.6 MB) | 5,559,094 |
| `windows-x86_64`, `windows-x86_64-msi` | `purequery_0.1.0_x64_en-US.msi` | 11,026,432 (11.0 MB) | 7,757,824 |
| `linux-x86_64`, `linux-x86_64-appimage` | `purequery_0.1.0_amd64.AppImage` | 89,438,712 (89.4 MB) | 86,956,536 |
| `linux-x86_64-deb` | `purequery_0.1.0_amd64.deb` | 12,927,950 (12.9 MB) | 9,357,398 |
| `linux-x86_64-rpm` | `purequery-0.1.0-1.x86_64.rpm` | 12,927,331 (12.9 MB) | 9,358,177 |
| `darwin-{aarch64,x86_64}` (+ `-app`) | `purequery_universal.app.tar.gz` | 21,881,862 (21.9 MB) | 16,097,445 |

- Not an updater artifact: `purequery_0.1.0_universal.dmg` 21,940,603.
- Expected saving: largest on the AppImage (squashfs keeps unchanged WebKitGTK blocks byte-equal); small on NSIS/MSI/deb/rpm/tarball, where one compressed stream holds the changed binary. Patch sizes are measured by TC-020.

## Acceptance Criteria

- AC-001: Given a `Release` run for tag N and a base release B with a `latest.json`, the workflow uploads to the (draft) release N one delta patch for each distinct artifact URL in N's `latest.json` whose platform key also exists in B's `latest.json`, plus one `deltas.json`; the base of each patch is the artifact B's `latest.json` lists for the same platform key. This also runs when one platform build job failed, for the artifacts N's `latest.json` lists.
- AC-002: Given no base release exists, B has no `latest.json` (today: `v0.1.0`), or no platform key is shared, the workflow uploads no `deltas.json` and no patch, and the build and draft release of N behave as today.
- AC-003: `patchgen` writes patches that round-trip: for every entry, applying the patch file to the base artifact gives bytes whose sha256 equals the entry `artifact_sha256`, and the patch file sha256 equals the entry `sha256`; this holds for all six artifact kinds in the size table, including the versionless `purequery_universal.app.tar.gz`, which is paired by platform key, not by file name.
- AC-004: Each `deltas.json` entry carries `from_version` (B), `to_version` (N), the new artifact file name, the platform keys it serves, the patch file name, `sha256` and `artifact_sha256`; `deltas.json` has a top-level `version` equal to N.
- AC-005: The app uses an entry only when `deltas.json` `version` equals the offered version, `from_version` equals the running version, and the entry artifact file name equals the file name of the URL the updater plugin resolved for this install; an MSI install never applies the NSIS patch and a `.deb` install never applies the AppImage patch.
- AC-006: Given a patch base tagged with the running version and a usable entry (AC-005), "Update now" (toast or Settings -> Updates) downloads the patch file, not the updater artifact, and writes one `info` line `update: delta from=<running> to=<offered> patch_bytes=<n> artifact_bytes=<n>`.
- AC-007: A patched artifact is installed only when the downloaded patch sha256 equals `sha256`, the patched bytes sha256 equals `artifact_sha256`, and the minisign signature that `latest.json` lists for the resolved artifact verifies the patched bytes against `plugins.updater.pubkey`; any failed check writes one `warn` line with the reason and the update continues with the full download.
- AC-008: Given no patch base, a patch base tagged with another version, `deltas.json` missing (HTTP 404), returning another HTTP error, for another version or not valid JSON, no usable entry, a patch download error, a patch download that receives no bytes for 60 s, or a patch apply error, the update completes through the full download (plugin signature check as today) and writes one line naming the reason (`info` for a miss, `warn` for an error); the user sees an error only when the full download fails too.
- AC-009: The app keeps exactly one patch base in `<app_data_dir>/updates/` (`artifact.bin` plus a `version` file); before the installer runs it replaces the cache with the bytes it is about to install, tagged with the offered version; the `version` file is removed before `artifact.bin` is written, so an interrupted write leaves a miss, never a stale match; a cache write failure writes a `warn` line and the install still runs.
- AC-010: No UI change: `UpdateController`, `UpdateChecker`, `UpdatesSection` and the toast keep their contracts and states; the progress percent comes from the bytes of whichever download runs (patch or full download), is a whole number clamped to 0..100, and is 0 while the total size is unknown (never `NaN`).
- AC-011: A second install request while one is in progress is rejected with an "update already in progress" error and a `warn` line, and starts no second download and no second installer.
- AC-012: Without a Tauri host (dev browser, Vitest/jsdom) the noop update controller stays in use and no update command is invoked.
- AC-013: Every new `#[tauri::command]` and the frontend controller follow `CLAUDE.md` `## Logging (mandatory)`: `update: ` area prefix, whitespace-free `key=value` identifiers, entry (`install requested`), success (`install done`), outcome and each failure branch logged; lines carry versions, URLs, file names, byte counts and reasons, never signature or key text. Today's `update: check`, `update: none`, `update: available version=<v>`, `update: install failed` and `update: relaunch` lines keep appearing, once per action.
- AC-014: `README.md` `## Releases & auto-update` gains one paragraph (CI publishes patches and `deltas.json` into the draft, the app falls back to the full download, the first delta comes on the second in-app update); `docs/learnings.md` gains the gotchas that `Update.target` is `{os}-{arch}` for every installer kind and that v2 updater artifacts keep their installer names (versionless macOS tarball).

## Test Cases

- TC-001 (happy path, patchgen): two fixture release dirs, each with a `latest.json` listing NSIS, MSI, AppImage, deb, rpm and `purequery_universal.app.tar.gz` URLs and small fake artifacts -> `patchgen` writes 6 patches and a `deltas.json` with `version` = new, one entry per distinct artifact, platform keys `darwin-aarch64`, `darwin-x86_64`, `darwin-aarch64-app`, `darwin-x86_64-app` on the tarball entry, `windows-x86_64` and `windows-x86_64-msi` on the MSI entry. Maps to: AC-001, AC-004
- TC-002 (round trip): for each entry of TC-001, apply the patch to the old fixture -> sha256 equals `artifact_sha256` and equals the new fixture sha256; patch file sha256 equals `sha256`. Maps to: AC-003
- TC-003 (edge, patchgen): new `latest.json` has a platform key absent from the old one (`linux-x86_64-rpm`) -> no entry for it, the other 5 still written. Maps to: AC-001
- TC-004 (edge, patchgen): old dir has no `latest.json` (the `v0.1.0` shape) -> exit 0, no `deltas.json`, no patch written. Maps to: AC-002
- TC-005 (CI review): `release.yml` -> the `deltas` job `needs: build` with `if: ${{ !cancelled() }}`, picks B with `gh` as the newest release that is neither draft nor prerelease and not N, downloads N's assets from the draft, and skips download, `patchgen` and upload when B is empty or B has no `latest.json`; the `build` job is unchanged. Maps to: AC-001, AC-002
- TC-006 (match): manifest `version` 0.1.4, entry `from_version` 0.1.3, artifact `purequery_0.1.4_x64_en-US.msi`; resolved URL ends in `purequery_0.1.4_x64-setup.exe` -> no entry selected; resolved URL ends in `_x64_en-US.msi` -> entry selected. Maps to: AC-005
- TC-007 (match edge): running 0.1.2, entry `from_version` 0.1.3 -> no entry; manifest `version` 0.1.5 while 0.1.4 is offered -> no entry. Maps to: AC-005, AC-008
- TC-008 (happy path, Rust): fake HTTP server serves `deltas.json` and a patch, cache holds the 0.1.3 fixture tagged 0.1.3, signature made with a test minisign key -> result bytes equal the new fixture, the full-download path is not called, one `update: delta` line with both byte counts. Maps to: AC-006, AC-013
- TC-009 (security): same as TC-008 but the patch is altered by one byte -> `warn` with `sha256` reason, full download used; patch valid but `artifact_sha256` altered -> `warn`, full download; hashes valid but signature from another key -> `warn` with signature reason, full download. Maps to: AC-007
- TC-010 (fallback): cases empty cache, cache tagged 0.1.1 while 0.1.3 runs, `deltas.json` 404, `deltas.json` 500, `deltas.json` = `not json`, `deltas.json` for another version, no entry for the resolved file name, patch URL 500, patch that does not apply -> each ends in the full download and writes exactly one reason line at the level in AC-008. Maps to: AC-008
- TC-011 (stall): fake server sends response headers for the patch, then no bytes -> after the read timeout the full download runs and one `warn` line names the reason. Maps to: AC-008
- TC-012 (full download fails after a miss): miss, then the full-download seam rejects -> the error reaches the caller and is logged. Maps to: AC-008
- TC-013 (cache): store 0.1.3 then 0.1.4 -> base for 0.1.4 returns the new bytes, base for 0.1.3 is a miss; `version` file present but `artifact.bin` missing -> miss; `artifact.bin` present but `version` missing -> miss; the install seam receives the bytes after the cache holds them tagged with the offered version. Maps to: AC-009
- TC-014 (cache failure): cache dir not writable -> `warn` line and install still called with the bytes. Maps to: AC-009
- TC-015 (progress): controller test with a fake progress stream `{downloaded: 50, total: 200}`, `{downloaded: 250, total: 200}`, `{downloaded: 10, total: null}` -> `onProgress` gets 25, 100, 0; the progress listener is removed after install resolves and after it rejects. Maps to: AC-010
- TC-016 (concurrency): call install twice without awaiting -> the second rejects with "update already in progress", one `warn` line, the fake download runs once. Maps to: AC-011
- TC-017 (no host): the env controller factory without `__TAURI_INTERNALS__` -> noop controller, mocked `invoke` never called with an update command. Maps to: AC-012
- TC-018 (logging): grep the new Rust and TS update code -> every line starts with `update: `, uses `key=value`, and no line formats `signature` or `pubkey`; an install run logs `install requested` and `install done`; a check, a miss-free install, a failing install and a relaunch each write the today line of AC-013 exactly once. Maps to: AC-013
- TC-019 (doc): read `README.md` and `docs/learnings.md` -> the paragraph and the two gotchas of AC-014 are present. Maps to: AC-014
- TC-020 (manual, release): run `Release` for R1 -> `deltas` job skips (B = `v0.1.0` has no `latest.json`); publish R1, run `Release` for R2 -> the draft R2 holds one patch per artifact plus `deltas.json`; copy patch and artifact byte counts into this file. Maps to: AC-001, AC-002
- TC-021 (manual, native Windows): install R1 from the NSIS installer, update in-app to R2 (full download, cache seeded), then to R3 -> the log file shows `update: delta` with `patch_bytes` below `artifact_bytes` and the app relaunches on R3; delete `<app_data_dir>/updates/` before the step to R3 -> full download and relaunch on R3. Maps to: AC-006, AC-008, AC-009
- TC-022 (manual, race): publish N before its `deltas` job uploads, then "Check for updates" -> full download, `info` line with the 404 reason, no error toast. Maps to: AC-008

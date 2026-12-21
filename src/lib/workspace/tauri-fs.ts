import {
  emptyDirsAfterRemoval,
  planReconcile,
  type ReadResult,
  type WorkspaceFs,
  type WriteResult,
} from "@pziel/pureui";
import { invoke } from "@tauri-apps/api/core";
import {
  type FileMap,
  WORKSPACE_FILE_RULES,
} from "@/lib/workspace/disk-format";

// The workspace folder is read and written by the app's own Rust commands (std::fs), NOT
// plugin-fs: a plugin-fs path must be in the webview fs scope, and a saved `workspacePath` the folder
// dialog never granted (moved folder, edited settings.json) failed with `forbidden path`.
function readFiles(rootPath: string): Promise<FileMap> {
  return invoke<FileMap>("workspace_read", { root: rootPath });
}

function applyFiles(
  rootPath: string,
  write: FileMap,
  remove: string[],
  removeDirs: string[],
): Promise<void> {
  return invoke<void>("workspace_apply", {
    root: rootPath,
    write,
    remove,
    removeDirs,
  });
}

async function toResult<T>(
  promise: Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await promise };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

async function writeOnce(
  rootPath: string,
  files: FileMap,
): Promise<WriteResult> {
  // Fresh/unreadable target: treat as empty, write everything.
  const read = await toResult(readFiles(rootPath));
  const current: FileMap = read.ok ? read.value : {};
  const plan = planReconcile(current, files, WORKSPACE_FILE_RULES);
  const written = await toResult(
    applyFiles(
      rootPath,
      plan.write,
      plan.remove,
      emptyDirsAfterRemoval(files, plan.remove),
    ),
  );
  if (!written.ok) {
    return {
      ok: false,
      error: `Failed to write workspace: ${written.error}`,
    };
  }
  return { ok: true };
}

export function createTauriWorkspaceFs(): WorkspaceFs {
  let queue: Promise<WriteResult> = Promise.resolve({ ok: true });
  return {
    readWorkspace: async (rootPath): Promise<ReadResult> => {
      const read = await toResult(readFiles(rootPath));
      if (!read.ok) {
        return { ok: false, error: `Failed to read workspace: ${read.error}` };
      }
      return { ok: true, files: read.value };
    },
    writeWorkspace: (rootPath, files): Promise<WriteResult> => {
      // Serialised: an overlapping write would reconcile against a stale disk listing and leave the
      // previous slug's file behind (a per-keystroke rename produced q/qw/qwe.db.json, one id).
      const run = queue.then(() => writeOnce(rootPath, files));
      queue = run;
      return run;
    },
    writeEnv: (rootPath, text): Promise<WriteResult> => {
      const run = queue.then(async (): Promise<WriteResult> => {
        const written = await toResult(
          applyFiles(rootPath, { ".env": text }, [], []),
        );
        if (!written.ok) {
          return { ok: false, error: `Failed to write .env: ${written.error}` };
        }
        return { ok: true };
      });
      queue = run;
      return run;
    },
  };
}

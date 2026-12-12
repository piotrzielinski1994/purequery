import type { FileMap } from "@/lib/workspace/disk-format";
import type { ReadResult, WorkspaceFs, WriteResult } from "@/lib/workspace/fs";
import { planReconcile } from "@/lib/workspace/reconcile";

export function createInMemoryWorkspaceFs(
  workspaces: Record<string, FileMap>,
): WorkspaceFs {
  return {
    readWorkspace: (rootPath): Promise<ReadResult> => {
      const files = workspaces[rootPath];
      if (!files) {
        return Promise.resolve({
          ok: false,
          error: `No workspace at ${rootPath}`,
        });
      }
      return Promise.resolve({ ok: true, files });
    },
    writeWorkspace: (rootPath, files): Promise<WriteResult> => {
      const current = workspaces[rootPath] ?? {};
      const plan = planReconcile(current, files);
      workspaces[rootPath] = {
        ...Object.fromEntries(
          Object.entries(current).filter(
            ([path]) => !plan.remove.includes(path),
          ),
        ),
        ...plan.write,
      };
      return Promise.resolve({ ok: true });
    },
    writeEnv: (rootPath, text): Promise<WriteResult> => {
      workspaces[rootPath] = { ...workspaces[rootPath], ".env": text };
      return Promise.resolve({ ok: true });
    },
  };
}

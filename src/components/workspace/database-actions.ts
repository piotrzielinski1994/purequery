import { save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { resolveForCommand } from "@/components/workspace/resolve-for-command";
import { useConnectionActions } from "@/components/workspace/use-connection";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { log, logError } from "@/lib/logging/log";
import { backupDatabase, estimateBackupRows } from "@/lib/tauri";
import {
  backupFilters,
  defaultBackupFileName,
  MAX_BACKUP_ROWS,
} from "@/lib/workspace/backup";
import { connectionOf, type DatabaseNode } from "@/lib/workspace/model";

// Database row actions shared by the row's context menu and the palette/hotkey triggers (which act
// on the selected database), so every trigger runs the same function.
export function useDatabaseActions() {
  const { expandedIds, toggleExpand, connections, envFor } = useWorkspace();
  const { connect, disconnect } = useConnectionActions();

  const toggleConnection = (node: DatabaseNode) => {
    if (connections.has(node.id)) {
      disconnect(node.id);
      // Collapse on disconnect: a disconnected database renders no table children (they need a live
      // connection), so an expanded chevron with nothing under it is misleading - and re-expanding
      // to reconnect would otherwise need a redundant collapse first.
      if (expandedIds.has(node.id)) {
        toggleExpand(node.id);
      }
      return;
    }
    connect(node.id, connectionOf(node));
  };

  // Export the database to a user-chosen file (native dump - no external tool: data-only INSERTs for
  // Postgres/MySQL, a file copy for SQLite, Extended-JSON JSONL for MongoDB). Cancelling the save
  // dialog is a no-op. Progress lands in the Logs tab (backend log stream); the outcome is a toast.
  //
  // Giant-DB guardrail: the native dump buffers the whole database in memory, so BEFORE the dialog
  // we ask for a fast row estimate and hard-block a database over MAX_BACKUP_ROWS (no dialog, no
  // dump). SQLite estimates 0 (its file-copy backup streams to disk, never gated).
  const runBackup = async (node: DatabaseNode) => {
    const config = resolveForCommand(
      connectionOf(node),
      envFor(node.id),
      "backup:",
      node.id,
    );
    if (config === null) {
      return;
    }
    log.info(`backup: start database_id=${node.id} engine=${node.engine}`);
    let estimate: number;
    try {
      estimate = await estimateBackupRows(config);
    } catch (error) {
      logError(`backup: failed database_id=${node.id}`, error);
      toast.error(error instanceof Error ? error.message : String(error), {
        duration: Infinity,
      });
      return;
    }
    if (estimate > MAX_BACKUP_ROWS) {
      log.warn(`backup: blocked database_id=${node.id} rows=${estimate}`);
      toast.error(
        `${node.name} is too large to back up (~${estimate.toLocaleString()} rows, limit ${MAX_BACKUP_ROWS.toLocaleString()}). In-app backup buffers the whole database in memory.`,
        { duration: Infinity },
      );
      return;
    }
    const path = await save({
      defaultPath: defaultBackupFileName(node, new Date()),
      filters: backupFilters(node.engine),
    });
    if (path === null) {
      log.info(`backup: cancelled database_id=${node.id}`);
      return;
    }
    toast.info(`Backing up ${node.name}...`);
    try {
      const summary = await backupDatabase(config, path);
      log.info(`backup: done database_id=${node.id} path=${summary.path}`);
      toast.success(`Backed up ${node.name} to ${summary.path}`);
    } catch (error) {
      logError(`backup: failed database_id=${node.id}`, error);
      toast.error(error instanceof Error ? error.message : String(error), {
        duration: Infinity,
      });
    }
  };

  return { toggleConnection, runBackup };
}

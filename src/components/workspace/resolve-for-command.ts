import { toast } from "sonner";
import { log } from "@/lib/logging/log";
import type { EnvMap } from "@/lib/workspace/dotenv";
import { resolveConnection } from "@/lib/workspace/env-tokens";
import type { ConnectionConfig } from "@/lib/workspace/model";

export function resolveForCommand(
  config: ConnectionConfig,
  env: EnvMap,
  area: "tree: connect" | "backup:",
  databaseId: string,
): ConnectionConfig | null {
  const resolution = resolveConnection(config, env);
  if (resolution.ok) {
    return resolution.config;
  }
  if (resolution.kind === "missing-env") {
    toast.warning(`Undefined .env key(s): ${resolution.missing.join(", ")}`, {
      duration: Infinity,
    });
    log.warn(
      `${area} blocked missing_env=${resolution.missing.length} database_id=${databaseId}`,
    );
    return null;
  }
  toast.warning("Port must resolve to a number from 1 to 65535", {
    duration: Infinity,
  });
  log.warn(`${area} blocked invalid_port database_id=${databaseId}`);
  return null;
}

import {
  createDeltaUpdateController,
  createNoopUpdateController,
  type DeltaUpdateDeps,
  type UpdateController,
  type UpdateProgress,
} from "@pziel/pureui";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { relaunch } from "@tauri-apps/plugin-process";
import { log } from "@/lib/logging/log";

export function createUpdateControllerForEnv(): UpdateController {
  if (!isTauri()) {
    return createNoopUpdateController();
  }
  return createDeltaUpdateController({
    check: () =>
      invoke<Awaited<ReturnType<DeltaUpdateDeps["check"]>>>("update_check"),
    install: () => invoke<void>("update_install"),
    relaunch,
    listenProgress: (onProgress) =>
      listen<UpdateProgress>("update-progress", (event) =>
        onProgress(event.payload),
      ),
    log: (level, message) => log[level](`update: ${message}`),
  });
}

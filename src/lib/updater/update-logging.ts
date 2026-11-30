import type { UpdateControllerDeps } from "@pziel/pureui";
import { log, logError } from "@/lib/logging/log";

type PluginUpdate = NonNullable<
  Awaited<ReturnType<UpdateControllerDeps["check"]>>
>;

function withInstallLogging(update: PluginUpdate): PluginUpdate {
  return {
    version: update.version,
    downloadAndInstall: async (onEvent) => {
      log.info(`update: install start version=${update.version}`);
      try {
        await update.downloadAndInstall(onEvent);
      } catch (error) {
        logError("update: install failed", error);
        throw error;
      }
    },
  };
}

export function withUpdateLogging(
  deps: UpdateControllerDeps,
): UpdateControllerDeps {
  return {
    check: async () => {
      log.info("update: check");
      try {
        const update = await deps.check();
        if (update === null) {
          log.info("update: none");
          return null;
        }
        log.info(`update: available version=${update.version}`);
        return withInstallLogging(update);
      } catch (error) {
        logError("update: check failed", error);
        throw error;
      }
    },
    relaunch: () => {
      log.info("update: relaunch");
      return deps.relaunch();
    },
  };
}

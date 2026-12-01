import type { UpdateController } from "@pziel/pureui";
import { log, logError } from "@/lib/logging/log";

type AvailableUpdate = NonNullable<
  Awaited<ReturnType<UpdateController["check"]>>
>;

function withInstallLogging(update: AvailableUpdate): AvailableUpdate {
  return {
    version: update.version,
    downloadAndInstall: async (onProgress) => {
      log.info(`update: install start version=${update.version}`);
      try {
        await update.downloadAndInstall(onProgress);
      } catch (error) {
        logError("update: install failed", error);
        throw error;
      }
    },
    relaunch: () => {
      log.info("update: relaunch");
      return update.relaunch();
    },
  };
}

export function withUpdateLogging(
  controller: UpdateController,
): UpdateController {
  return {
    check: async () => {
      log.info("update: check");
      try {
        const update = await controller.check();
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
  };
}

import { invoke } from "@tauri-apps/api/core";

export type AppLogLevel = "trace" | "debug" | "info" | "warn" | "error";

const CONSOLE_METHOD: Record<AppLogLevel, "debug" | "info" | "warn" | "error"> =
  {
    trace: "debug",
    debug: "debug",
    info: "info",
    warn: "warn",
    error: "error",
  };

function hasTauriHost(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function writeLog(level: AppLogLevel, message: string): void {
  if (!hasTauriHost()) {
    console[CONSOLE_METHOD[level]](message);
    return;
  }
  try {
    Promise.resolve(invoke("log_message", { level, message })).catch(() => {});
  } catch {
    return;
  }
}

export const log: Record<AppLogLevel, (message: string) => void> = {
  trace: (message) => writeLog("trace", message),
  debug: (message) => writeLog("debug", message),
  info: (message) => writeLog("info", message),
  warn: (message) => writeLog("warn", message),
  error: (message) => writeLog("error", message),
};

export function logError(message: string, error: unknown): void {
  writeLog("error", `${message}: ${String(error)}`);
}

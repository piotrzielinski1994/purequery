import {
  cn,
  LogsPanel,
  LogsPanelList,
  LogsPanelSearch,
  ScrollArea,
} from "@pziel/pureui";
import { Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SqlText } from "@/components/workspace/sql-text";
import { Tab, TabBar } from "@/components/workspace/tab-bar";
import {
  useChrome,
  useLogLines,
  useWorkspace,
} from "@/components/workspace/workspace-context";
import { useViewActions } from "@/lib/actions/view-actions";
import { log } from "@/lib/logging/log";

type ConsoleTab = "log" | "changes" | "history" | "logs";

const LOG_KV_FIELDS = [
  "connection_id",
  "engine",
  "kind",
  "table",
  "tables",
  "rows",
  "affected",
  "statements",
] as const;

// Whether the active tab has clearable content (History entries / pending edits / Console log lines
// / application log lines).
function clearTarget(
  tab: ConsoleTab,
  historyCount: number,
  pendingCount: number,
  logCount: number,
  appLogCount: number,
): boolean {
  if (tab === "history") {
    return historyCount > 0;
  }
  if (tab === "changes") {
    return pendingCount > 0;
  }
  if (tab === "logs") {
    return appLogCount > 0;
  }
  return logCount > 0;
}

// The Clear action for the active tab: History clears history, Changes discards all pending edits
// (which logs its own line), Console (log) clears the script-output lines, Logs clears the
// application log lines.
function clearForTab(
  tab: ConsoleTab,
  actions: {
    clearHistory: () => void;
    discardAllPendingEdits: () => void;
    clearConsole: () => void;
    clearLogLines: () => void;
  },
): () => void {
  if (tab === "changes") {
    return actions.discardAllPendingEdits;
  }
  const clear =
    tab === "history"
      ? actions.clearHistory
      : tab === "logs"
        ? actions.clearLogLines
        : actions.clearConsole;
  return () => {
    log.info(`layout: console clear tab=${tab}`);
    clear();
  };
}

export function Console() {
  const {
    consoleLines,
    pendingEdits,
    discardPendingEdit,
    discardAllPendingEdits,
    history,
    clearHistory,
    clearConsole,
  } = useWorkspace();
  const { logLines, clearLogLines } = useLogLines();
  const { pendingPanelFocus, consumePanelFocus } = useChrome();
  const sectionRef = useRef<HTMLElement>(null);
  // Grab focus when the console is toggled visible so the region is keyboard-reachable
  // immediately (mirrors the sidebar's roving-row focus).
  useEffect(() => {
    if (pendingPanelFocus !== "console") {
      return;
    }
    sectionRef.current?.focus();
    consumePanelFocus();
  }, [pendingPanelFocus, consumePanelFocus]);
  const pendingCount = pendingEdits.length;
  const [tab, setTab] = useState<ConsoleTab>("log");
  // Auto-focus Changes on the first edit (0 -> 1) and History on each new run,
  // both only on the rising edge so manual tab choices otherwise stick.
  const [prevCount, setPrevCount] = useState(pendingCount);
  if (prevCount !== pendingCount) {
    if (prevCount === 0 && pendingCount > 0) {
      setTab("changes");
    }
    setPrevCount(pendingCount);
  }
  const [prevHistory, setPrevHistory] = useState(history.length);
  if (prevHistory !== history.length) {
    if (history.length > prevHistory) {
      setTab("history");
    }
    setPrevHistory(history.length);
  }
  // Focus the Console (log) tab when a script run emits its first line, so output is visible even if
  // the user was on History/Changes (mirrors the history/changes rising-edge focus).
  const [prevLog, setPrevLog] = useState(consoleLines.length);
  if (prevLog !== consoleLines.length) {
    if (consoleLines.length > prevLog) {
      setTab("log");
    }
    setPrevLog(consoleLines.length);
  }
  const canClear = clearTarget(
    tab,
    history.length,
    pendingCount,
    consoleLines.length,
    logLines.length,
  );
  const clearActiveTab = () => {
    if (!canClear) {
      log.info(`layout: console clear skipped reason=empty tab=${tab}`);
      return;
    }
    clearForTab(tab, {
      clearHistory,
      discardAllPendingEdits,
      clearConsole,
      clearLogLines,
    })();
  };
  useViewActions({ "clear-console": clearActiveTab });

  return (
    <LogsPanel lines={logLines} kvFields={LOG_KV_FIELDS}>
      <section
        ref={sectionRef}
        tabIndex={-1}
        aria-label="Console"
        className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/30 font-mono text-xs outline-none"
      >
        <TabBar
          ariaLabel="Console panels"
          className="h-7"
          trailing={
            <div className="ml-auto flex items-center">
              {tab === "logs" ? (
                <LogsPanelSearch placeholder="level:error connection_id:db1 ..." />
              ) : null}
              {canClear ? (
                <button
                  type="button"
                  aria-label="Clear"
                  title="Clear"
                  onClick={clearActiveTab}
                  className="px-3 py-1.5 text-muted-foreground hover:text-foreground"
                >
                  <Trash2 className="size-3.5" />
                </button>
              ) : null}
            </div>
          }
        >
          <Tab
            isActive={tab === "history"}
            onSelect={() => setTab("history")}
            labelClassName="text-xs tracking-wide"
          >
            History{history.length > 0 ? ` (${history.length})` : ""}
          </Tab>
          <Tab
            isActive={tab === "changes"}
            onSelect={() => setTab("changes")}
            labelClassName="text-xs tracking-wide"
          >
            Changes{pendingCount > 0 ? ` (${pendingCount})` : ""}
          </Tab>
          <Tab
            isActive={tab === "log"}
            onSelect={() => setTab("log")}
            labelClassName="text-xs tracking-wide"
          >
            Console
          </Tab>
          <Tab
            isActive={tab === "logs"}
            onSelect={() => setTab("logs")}
            labelClassName="text-xs tracking-wide"
          >
            Logs{logLines.length > 0 ? ` (${logLines.length})` : ""}
          </Tab>
        </TabBar>
        {tab === "log" ? (
          <ScrollArea key="log" className="min-h-0 flex-1">
            <ul className="p-2">
              {consoleLines.map((line, index) => (
                <li
                  key={index}
                  className={cn(
                    "py-0.5",
                    line.startsWith("[error]")
                      ? "text-red-600 dark:text-red-400"
                      : "text-muted-foreground",
                  )}
                >
                  {line}
                </li>
              ))}
            </ul>
          </ScrollArea>
        ) : tab === "changes" ? (
          <ScrollArea key="changes" className="min-h-0 flex-1">
            {pendingCount === 0 ? (
              <p className="p-3 text-muted-foreground">No pending changes.</p>
            ) : (
              <ul aria-label="Pending changes">
                {pendingEdits.map((edit) => (
                  <li
                    key={edit.id}
                    className="flex items-center gap-2 border-b px-3 py-1.5 last:border-b-0"
                  >
                    <SqlText
                      sql={edit.sql}
                      className="min-w-0 flex-1 break-all whitespace-pre-wrap"
                    />
                    <button
                      type="button"
                      aria-label={
                        edit.kind === "cell"
                          ? `Discard change to ${edit.column}`
                          : `Discard ${edit.kind}`
                      }
                      onClick={() => discardPendingEdit(edit.id)}
                      className="shrink-0 p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </ScrollArea>
        ) : tab === "logs" ? (
          <LogsPanelList key="logs" />
        ) : (
          <ScrollArea key="history" className="min-h-0 flex-1">
            {history.length === 0 ? (
              <p className="p-3 text-muted-foreground">
                No queries run yet this session.
              </p>
            ) : (
              <ul aria-label="Query history">
                {history.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-col gap-0.5 border-b px-3 py-1.5 last:border-b-0"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          entry.status === "success"
                            ? "text-green-600 dark:text-green-400"
                            : "text-red-600 dark:text-red-400",
                        )}
                      >
                        {entry.status === "success" ? "OK" : "ERR"}
                      </span>
                      <span className="text-muted-foreground">{entry.at}</span>
                      <span className="truncate text-muted-foreground">
                        {entry.message}
                      </span>
                    </div>
                    <SqlText
                      sql={entry.sql}
                      className="block break-all whitespace-pre-wrap"
                    />
                  </li>
                ))}
              </ul>
            )}
          </ScrollArea>
        )}
      </section>
    </LogsPanel>
  );
}

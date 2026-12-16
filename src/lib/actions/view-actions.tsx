import { matchesAny } from "@pziel/pureui";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { log } from "@/lib/logging/log";
import { DEFAULT_SETTINGS } from "@/lib/settings/settings";
import { useSettingsOptional } from "@/lib/settings/settings-context";
import type { ShortcutActionId } from "@/lib/shortcuts/registry";
import { resolveShortcuts } from "@/lib/shortcuts/resolve";
import { isEditableTarget } from "@/lib/workspace/is-editable-target";

export type ActionHandlers = Partial<Record<ShortcutActionId, () => void>>;

type ReadHandlers = () => ActionHandlers;

type ActionsContextValue = {
  registerActions: (read: ReadHandlers) => () => void;
  runAction: (id: ShortcutActionId) => void;
};

const ActionsContext = createContext<ActionsContextValue | null>(null);

// Mounted views (table card, SQL pane, sidebar, console, ...) register the handlers they own here, so
// the command palette runs the same function the view's button and hotkey run. Ported from puredeck's
// palette-context.
export function ActionsProvider({ children }: { children: ReactNode }) {
  const sourcesRef = useRef<ReadHandlers[]>([]);
  const registerActions = useCallback((read: ReadHandlers) => {
    sourcesRef.current = [...sourcesRef.current, read];
    return () => {
      sourcesRef.current = sourcesRef.current.filter(
        (source) => source !== read,
      );
    };
  }, []);
  const runAction = useCallback((id: ShortcutActionId) => {
    const handler = sourcesRef.current
      .map((read) => read()[id])
      .filter((candidate) => candidate !== undefined)
      .at(-1);
    if (!handler) {
      log.info(`palette: skipped command=${id} reason=no-target`);
      return;
    }
    handler();
  }, []);
  const value = useMemo(
    () => ({ registerActions, runAction }),
    [registerActions, runAction],
  );
  return (
    <ActionsContext.Provider value={value}>{children}</ActionsContext.Provider>
  );
}

export function useRunAction(): (id: ShortcutActionId) => void {
  const runAction = useContext(ActionsContext)?.runAction;
  return (
    runAction ??
    ((id) => log.info(`palette: skipped command=${id} reason=no-target`))
  );
}

// Exposes a view's handlers to the palette while `enabled` (e.g. only in the focused pane). No-op
// without an ActionsProvider (isolated component tests).
export function useRegisterActions(
  handlers: ActionHandlers,
  enabled = true,
): void {
  const register = useContext(ActionsContext)?.registerActions;
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    if (!enabled) {
      return;
    }
    return register?.(() => latest.current);
  }, [register, enabled]);
}

type ViewActionOptions = {
  enabled?: boolean;
  // Fire even while typing in an input or a CodeMirror editor (e.g. cancel a running query).
  allowInEditable?: boolean;
};

// Binds each handler to its effective (user-rebindable) hotkeys via a window keydown listener and
// exposes the same handler to the palette. matchesAny, not tanstack useHotkeys: purequery tests
// fire meta OR ctrl, which the lib's jsdom platform detection does not accept.
export function useViewActions(
  handlers: ActionHandlers,
  { enabled = true, allowInEditable = false }: ViewActionOptions = {},
): void {
  useRegisterActions(handlers, enabled);
  const shortcuts =
    useSettingsOptional()?.settings.shortcuts ?? DEFAULT_SETTINGS.shortcuts;
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const effective = resolveShortcuts(shortcuts);
    const onKeyDown = (event: KeyboardEvent) => {
      if (!allowInEditable && isEditableTarget(event.target)) {
        return;
      }
      const hit = (Object.keys(latest.current) as ShortcutActionId[]).find(
        (id) => matchesAny(event, effective[id]),
      );
      const handler = hit ? latest.current[hit] : undefined;
      if (!handler) {
        return;
      }
      event.preventDefault();
      handler();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, allowInEditable, shortcuts]);
}

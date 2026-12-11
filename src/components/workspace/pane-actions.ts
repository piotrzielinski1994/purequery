import { focusPaneElement } from "@/components/workspace/content";
import { useWorkspace } from "@/components/workspace/workspace-context";
import type { PaneDirection } from "@/lib/workspace/panes";

export type PaneActionId =
  | "split-pane-right"
  | "split-pane-down"
  | "focus-pane-left"
  | "focus-pane-right"
  | "focus-pane-up"
  | "focus-pane-down"
  | "close-pane";

const DIRECTIONS: Partial<Record<PaneActionId, PaneDirection>> = {
  "focus-pane-left": "left",
  "focus-pane-right": "right",
  "focus-pane-up": "up",
  "focus-pane-down": "down",
};

// One entry point for the pane shortcuts and palette commands: changes the pane state, then moves DOM
// focus into the pane that now holds the focus.
export function usePaneActions(): (action: PaneActionId) => void {
  const { splitPane, closePane, focusPaneInDirection, panes } = useWorkspace();
  return (action) => {
    if (action === "split-pane-right" || action === "split-pane-down") {
      focusPaneElement(
        splitPane(action === "split-pane-right" ? "horizontal" : "vertical"),
      );
      return;
    }
    if (action === "close-pane") {
      if (Object.keys(panes.panes).length > 1) {
        focusPaneElement(closePane());
      }
      return;
    }
    const direction = DIRECTIONS[action];
    const target = direction ? focusPaneInDirection(direction) : null;
    if (target !== null) {
      focusPaneElement(target);
    }
  };
}

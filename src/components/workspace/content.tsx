import {
  type CSSProperties,
  memo,
  type ReactNode,
  useEffect,
  useRef,
} from "react";
import { ContentHeader } from "@/components/workspace/content-header";
import { DatabaseCard } from "@/components/workspace/database-card";
import { HorizontalSplit } from "@/components/workspace/horizontal-split";
import { TableCard } from "@/components/workspace/table-card";
import {
  PaneScope,
  useChrome,
  useWorkspace,
} from "@/components/workspace/workspace-context";
import type { PaneLayout } from "@/lib/workspace/panes";

function ActiveCard() {
  const { activeNode, onOpenWorkspace } = useWorkspace();

  if (!activeNode) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm text-muted-foreground">
            No workspace folder open.
          </p>
          {onOpenWorkspace && (
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="border border-border px-3 py-1.5 text-sm hover:bg-accent"
            >
              Open workspace folder...
            </button>
          )}
        </div>
      </div>
    );
  }

  if (activeNode.kind === "table") {
    return <TableCard />;
  }

  return <DatabaseCard />;
}

// Moves DOM focus into a pane after a keyboard pane switch / split, so the pane's own shortcuts
// (grid, editor) work at once. Deferred: the target pane may mount in the same update. The latest
// request wins, so a stale timer never pulls focus back to a pane the user already left.
let requestedPaneFocus: string | null = null;

export function focusPaneElement(paneId: string) {
  requestedPaneFocus = paneId;
  setTimeout(() => {
    if (requestedPaneFocus !== paneId) {
      return;
    }
    requestedPaneFocus = null;
    const element = document.querySelector<HTMLElement>(
      `[data-pane-id="${CSS.escape(paneId)}"]`,
    );
    if (element && !element.contains(document.activeElement)) {
      element.focus();
    }
  }, 0);
}

function PaneView({ paneId }: { paneId: string }) {
  const { panes, focusPane, accentColorFor } = useWorkspace();
  const activeTabId = panes.panes[paneId]?.activeTabId ?? null;
  // Each pane recolours its own borders with its active tab's database accent.
  const accent = activeTabId ? accentColorFor(activeTabId) : null;
  return (
    <PaneScope paneId={paneId}>
      <section
        data-pane-id={paneId}
        aria-label="Pane"
        tabIndex={-1}
        onPointerDownCapture={() => focusPane(paneId)}
        onFocusCapture={() => focusPane(paneId)}
        className="flex h-full min-h-0 min-w-0 flex-col outline-none"
        style={accent ? ({ "--border": accent } as CSSProperties) : undefined}
      >
        <ContentHeader />
        <div className="min-h-0 flex-1">
          <ActiveCard />
        </div>
      </section>
    </PaneScope>
  );
}

function PaneTree({ layout }: { layout: PaneLayout }): ReactNode {
  const { setPaneSplitRatio } = useWorkspace();
  if (layout.kind === "pane") {
    return <PaneView paneId={layout.paneId} />;
  }
  return (
    <HorizontalSplit
      key={layout.id}
      ariaLabel="Resize panes"
      className="h-full w-full"
      orientation={layout.orientation}
      initialLeftPercent={layout.ratio * 100}
      onLeftPercentChange={(percent) =>
        setPaneSplitRatio(layout.id, percent / 100)
      }
      left={<PaneTree layout={layout.first} />}
      right={<PaneTree layout={layout.second} />}
    />
  );
}

function Panes() {
  const { panes } = useWorkspace();
  return <PaneTree layout={panes.layout} />;
}

// Memoized (no props): a sidebar/console toggle re-renders WorkspaceLayout/Main, but this
// content subtree (incl. the heavy TableCard grid) must NOT re-render from that - it only changes
// when the panes/tabs do (via Panes' own workspace subscription).
export const Content = memo(function Content() {
  const { pendingPanelFocus, consumePanelFocus } = useChrome();
  const regionRef = useRef<HTMLDivElement>(null);
  // When a panel is toggled hidden, focus returns here so it never sticks on the
  // unmounted panel.
  useEffect(() => {
    if (pendingPanelFocus !== "content") {
      return;
    }
    regionRef.current?.focus();
    consumePanelFocus();
  }, [pendingPanelFocus, consumePanelFocus]);

  return (
    <div
      ref={regionRef}
      tabIndex={-1}
      className="flex h-full flex-col outline-none"
    >
      <Panes />
    </div>
  );
});

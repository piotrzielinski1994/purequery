import { Pane, PaneLayoutView, paneCount } from "@pziel/pureui";
import { type CSSProperties, memo, useEffect, useRef } from "react";
import { ContentHeader } from "@/components/workspace/content-header";
import { DatabaseCard } from "@/components/workspace/database-card";
import { FolderCard } from "@/components/workspace/folder-card";
import { SettingsView } from "@/components/workspace/settings-view";
import { TableCard } from "@/components/workspace/table-card";
import {
  PaneScope,
  useChrome,
  useWorkspace,
} from "@/components/workspace/workspace-context";
import { SETTINGS_TAB_ID } from "@/lib/workspace/model";

function ActiveCard() {
  const { activeNode, activeTabId, onOpenWorkspace } = useWorkspace();

  if (activeTabId === SETTINGS_TAB_ID) {
    return <SettingsView />;
  }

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

  if (activeNode.kind === "folder") {
    return <FolderCard />;
  }

  if (activeNode.kind === "table") {
    return <TableCard />;
  }

  return <DatabaseCard />;
}

function PaneView({ paneId }: { paneId: string }) {
  const { panes, focusPane, accentColorFor } = useWorkspace();
  const activeTabId = panes.panes[paneId]?.activeTabId ?? null;
  // Each pane recolours its own borders with its active tab's database accent.
  const accent = activeTabId ? accentColorFor(activeTabId) : null;
  return (
    <PaneScope paneId={paneId}>
      <Pane
        paneId={paneId}
        isFocused={panes.focusedPaneId === paneId}
        paneCount={paneCount(panes)}
        onActivate={focusPane}
        style={accent ? ({ "--border": accent } as CSSProperties) : undefined}
      >
        <ContentHeader />
        <div className="min-h-0 flex-1">
          <ActiveCard />
        </div>
      </Pane>
    </PaneScope>
  );
}

function Panes() {
  const { panes, setPaneSplitRatio } = useWorkspace();
  return (
    <PaneLayoutView
      layout={panes.layout}
      renderPane={(paneId) => <PaneView paneId={paneId} />}
      onRatioCommit={setPaneSplitRatio}
    />
  );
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

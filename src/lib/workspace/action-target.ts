// The node a single-target tree action (rename, connect, backup, edit .env) applies to: the one
// selected node, else the active tab when nothing is selected. A multi-selection has no single target.
export function actionTargetId(
  selectedIds: ReadonlySet<string>,
  activeTabId: string | null,
): string | null {
  if (selectedIds.size === 1) {
    return [...selectedIds][0] ?? null;
  }
  return selectedIds.size === 0 ? activeTabId : null;
}

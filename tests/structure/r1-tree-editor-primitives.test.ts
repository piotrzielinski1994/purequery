// @vitest-environment node
import { describe, expect, it } from "vitest";
import { existing, filesMatching } from "./scan";

describe("R1 purequery uses the pureui tree model and editor primitives", () => {
  // AC-015 - structure: the app copies of the moved modules are gone
  it("should not keep the app copies of the moved tree, find, token and fs modules if pureui owns them", () => {
    expect(
      existing([
        "src/components/workspace/tree-dnd.tsx",
        "src/components/workspace/tree-nav.tsx",
        "src/components/workspace/find-bar.tsx",
        "src/components/workspace/find-bar.stories.tsx",
        "src/components/workspace/editor-find.tsx",
        "src/components/workspace/token-suggestions.tsx",
        "src/components/workspace/token-suggestions.stories.tsx",
        "src/components/ui/hover-card.tsx",
        "src/lib/workspace/move.ts",
        "src/lib/workspace/tree-edit.ts",
        "src/lib/workspace/tree-locate.ts",
        "src/lib/workspace/tree-select.ts",
        "src/lib/workspace/reconcile.ts",
        "src/lib/workspace/fs.ts",
        "src/lib/workspace/tauri-folder-picker.ts",
      ]),
    ).toEqual([]);
  });

  // AC-020, TC-032 - structure: no source, test or story imports a moved path or uses the app find class
  it("should not import a moved module or use the app find panel class if pureui owns them", () => {
    expect(
      filesMatching(
        /@\/components\/workspace\/(tree-dnd|tree-nav|find-bar|editor-find|token-suggestions)["']|@\/components\/ui\/hover-card["']|@\/lib\/workspace\/(move|tree-edit|tree-locate|tree-select|reconcile|fs|tauri-folder-picker)["']|cm-purequery-find/,
      ),
    ).toEqual([]);
  });
});

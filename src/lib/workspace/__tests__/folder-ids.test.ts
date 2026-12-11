import { describe, expect, it } from "vitest";

import { folderIds, type TreeNode } from "@/lib/workspace/model";

describe("folderIds", () => {
  it("should list every nested folder id and skip databases", () => {
    const tree = [
      {
        kind: "folder",
        id: "a",
        name: "a",
        children: [
          { kind: "folder", id: "b", name: "b", children: [] },
          { kind: "database", id: "db" },
        ],
      },
      { kind: "folder", id: "c", name: "c", children: [] },
    ] as unknown as TreeNode[];

    expect(folderIds(tree)).toEqual(["a", "b", "c"]);
  });
});

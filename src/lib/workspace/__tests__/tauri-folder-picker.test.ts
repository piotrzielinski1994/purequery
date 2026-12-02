import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTauriFolderPicker } from "@/lib/workspace/tauri-folder-picker";

const open = vi.fn();
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: (...args: unknown[]) => open(...args),
}));

beforeEach(() => {
  open.mockReset();
});

describe("createTauriFolderPicker", () => {
  it("should request a recursive directory pick so files in subfolders stay inside the fs scope", async () => {
    open.mockResolvedValue("C:/ws");

    await expect(createTauriFolderPicker().pick()).resolves.toBe("C:/ws");
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ directory: true, recursive: true }),
    );
  });
});

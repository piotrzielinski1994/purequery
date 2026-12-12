import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { SaveScriptDialog } from "@/components/workspace/save-script-dialog";

const meta = {
  title: "Workspace/SaveScriptDialog",
  component: SaveScriptDialog,
  tags: ["autodocs"],
  args: { open: true, onOpenChange: fn(), onSave: fn() },
} satisfies Meta<typeof SaveScriptDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};

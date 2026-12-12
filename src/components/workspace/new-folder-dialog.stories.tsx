import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { NewFolderDialog } from "@/components/workspace/new-folder-dialog";
import { withWorkspace } from "@/test/stories";

const meta = {
  title: "Workspace/NewFolderDialog",
  component: NewFolderDialog,
  tags: ["autodocs"],
  decorators: [withWorkspace()],
  args: { open: true, onOpenChange: fn() },
} satisfies Meta<typeof NewFolderDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};

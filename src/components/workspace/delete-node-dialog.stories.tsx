import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { DeleteNodeDialog } from "@/components/workspace/delete-node-dialog";
import { adminDb, appDb, fixtureTree } from "@/test/stories";

const meta = {
  title: "Workspace/DeleteNodeDialog",
  component: DeleteNodeDialog,
  tags: ["autodocs"],
  args: { nodes: [appDb], onOpenChange: fn(), onConfirm: fn() },
} satisfies Meta<typeof DeleteNodeDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Database: Story = {};

export const Folder: Story = {
  args: { nodes: [fixtureTree[0]] },
};

export const MultipleItems: Story = {
  args: { nodes: [appDb, adminDb, fixtureTree[1]] },
};

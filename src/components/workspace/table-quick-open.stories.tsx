import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { TableQuickOpen } from "@/components/workspace/table-quick-open";
import { buildQuickOpenEntries } from "@/lib/workspace/quick-open";
import { fixtureTree } from "@/test/stories";

const meta = {
  title: "Workspace/TableQuickOpen",
  component: TableQuickOpen,
  tags: ["autodocs"],
  args: {
    open: true,
    onOpenChange: fn(),
    entries: buildQuickOpenEntries(fixtureTree),
    onSelect: fn(),
  },
} satisfies Meta<typeof TableQuickOpen>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithEntries: Story = {};

export const NoEntries: Story = {
  args: { entries: [] },
};

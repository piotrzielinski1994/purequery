import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { MockDataDialog } from "@/components/workspace/mock-data-dialog";
import { STORY_TABLE_ROWS } from "@/test/stories";

const meta = {
  title: "Workspace/MockDataDialog",
  component: MockDataDialog,
  tags: ["autodocs"],
  args: {
    open: true,
    columns: STORY_TABLE_ROWS.columns.map((column) => ({
      name: column.name,
      dataType: column.dataType,
      isPrimaryKey: column.isPrimaryKey,
    })),
    canGenerate: true,
    onStageInserts: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof MockDataDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const CanGenerate: Story = {};

export const ReadOnlyDatabase: Story = {
  args: {
    canGenerate: false,
    disabledReason: "The database is read-only.",
  },
};

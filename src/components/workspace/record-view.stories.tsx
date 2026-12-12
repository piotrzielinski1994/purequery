import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { fn } from "storybook/test";
import { RecordView } from "@/components/workspace/record-view";
import {
  STORY_GRID_COLUMNS,
  STORY_TABLE_ROWS,
  withFrame,
} from "@/test/stories";

const dataTypes = Object.fromEntries(
  STORY_TABLE_ROWS.columns.map((column) => [column.name, column.dataType]),
);

const isClean: ComponentProps<typeof RecordView>["isDirtyColumn"] = () => false;

const meta = {
  title: "Workspace/RecordView",
  component: RecordView,
  tags: ["autodocs"],
  decorators: [withFrame("w-[40rem] border")],
  args: {
    columns: STORY_GRID_COLUMNS,
    row: STORY_TABLE_ROWS.rows[0],
    isDirtyColumn: isClean,
    dataTypes,
  },
} satisfies Meta<typeof RecordView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ReadOnly: Story = {};

export const EditableWithDirtyCell: Story = {
  args: {
    editable: true,
    onCommitEdit: fn(),
    isDirtyColumn: (column) => column === "email",
  },
};

export const NullValues: Story = {
  args: { row: STORY_TABLE_ROWS.rows[2] },
};

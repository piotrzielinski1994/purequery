import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { JsonView } from "@/components/workspace/json-view";
import {
  STORY_GRID_COLUMNS,
  STORY_TABLE_ROWS,
  withFrame,
} from "@/test/stories";

const meta = {
  title: "Workspace/JsonView",
  component: JsonView,
  tags: ["autodocs"],
  decorators: [withFrame("flex h-80 w-[40rem] flex-col border")],
  args: { columns: STORY_GRID_COLUMNS, rows: STORY_TABLE_ROWS.rows },
} satisfies Meta<typeof JsonView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ReadOnly: Story = {};

export const Editable: Story = {
  args: { onSave: fn(() => null) },
};

export const ValidationError: Story = {
  args: { onSave: fn(() => 'Unknown column "nickname"') },
};

export const Empty: Story = {
  args: { rows: [] },
};

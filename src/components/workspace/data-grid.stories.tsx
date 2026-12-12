import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { fn } from "storybook/test";
import { type Cell, DataGrid } from "@/components/workspace/data-grid";
import {
  STORY_GRID_COLUMN_META,
  STORY_GRID_COLUMN_TYPES,
  STORY_GRID_COLUMNS,
  STORY_TABLE_ROWS,
  withFrame,
} from "@/test/stories";

const rows = STORY_TABLE_ROWS.rows;

const valueAt = (rowIndex: number, column: string): Cell =>
  rows[rowIndex]?.[STORY_GRID_COLUMNS.indexOf(column)] ?? null;

const isClean: ComponentProps<typeof DataGrid>["isDirtyAt"] = () => false;

const meta = {
  title: "Workspace/DataGrid",
  component: DataGrid,
  tags: ["autodocs"],
  decorators: [withFrame("h-80 w-[60rem] overflow-auto border")],
  args: {
    columns: STORY_GRID_COLUMNS,
    rows,
    selectedRows: new Set<number>(),
    onSelectRow: fn(),
    editable: false,
    editValueAt: valueAt,
    isDirtyAt: isClean,
    onCommitEdit: fn(),
    shortcuts: {},
    columnTypes: STORY_GRID_COLUMN_TYPES,
    onCopyRows: fn(),
  },
} satisfies Meta<typeof DataGrid>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ReadOnlyResults: Story = {};

export const Editable: Story = {
  args: {
    editable: true,
    columnMeta: STORY_GRID_COLUMN_META,
    sort: { column: "name", descending: false },
    onSortColumn: fn(),
    editValueAt: (rowIndex, column) =>
      rowIndex === 1 && column === "email"
        ? "linus@kernel.org"
        : valueAt(rowIndex, column),
    isDirtyAt: (rowIndex, column) => rowIndex === 1 && column === "email",
    isDeletedRow: (rowIndex) => rowIndex === 3,
    onDeleteRow: fn(),
    onDeleteRows: fn(),
    onUndeleteRow: fn(),
    onCloneRow: fn(),
    onExportRows: fn(),
    onCopySql: fn(),
    foreignKeys: [
      {
        name: "users_team_id_fkey",
        columns: ["team_id"],
        referencedTable: "teams",
        referencedSchema: null,
        referencedColumns: ["id"],
      },
    ],
    onFollowForeignKey: fn(),
  },
};

export const MultiSelection: Story = {
  args: {
    selectedRows: new Set([0, 2, 4]),
    columnMeta: STORY_GRID_COLUMN_META,
  },
};

export const Empty: Story = {
  args: { rows: [], columnMeta: STORY_GRID_COLUMN_META },
};

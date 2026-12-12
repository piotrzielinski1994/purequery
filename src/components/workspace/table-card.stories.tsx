import type { Meta, StoryObj } from "@storybook/react-vite";
import { TableCard } from "@/components/workspace/table-card";
import {
  appDb,
  connectedTo,
  failWith,
  readOnlyAppDb,
  withDatabase,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/TableCard",
  component: TableCard,
  tags: ["autodocs"],
  decorators: [withFrame("flex h-[32rem] w-[64rem] flex-col border")],
} satisfies Meta<typeof TableCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const LiveTable: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: "tbl-users", ...connectedTo(appDb) }),
  ],
};

export const EmptyTable: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: "tbl-empty", ...connectedTo(appDb) }),
  ],
};

export const ReadOnlyDatabase: Story = {
  decorators: [
    withWorkspace({
      tree: withDatabase(readOnlyAppDb),
      initialActiveTabId: "tbl-users",
      ...connectedTo(readOnlyAppDb),
    }),
  ],
};

export const JsonView: Story = {
  decorators: [
    withWorkspace({
      initialActiveTabId: "tbl-users",
      initialJsonView: true,
      ...connectedTo(appDb),
    }),
  ],
};

export const LoadError: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: "tbl-users", ...connectedTo(appDb) }),
  ],
  parameters: {
    ipc: { fetch_table: failWith('relation "users" does not exist') },
  },
};

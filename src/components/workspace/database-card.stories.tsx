import type { Meta, StoryObj } from "@storybook/react-vite";
import { DatabaseCard } from "@/components/workspace/database-card";
import {
  appDb,
  connectedTo,
  failWith,
  mongoDb,
  pending,
  RunOnMount,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/DatabaseCard",
  component: DatabaseCard,
  tags: ["autodocs"],
  decorators: [withFrame("h-[32rem] w-[64rem] border")],
} satisfies Meta<typeof DatabaseCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
  ],
};

export const Connecting: Story = {
  decorators: [withWorkspace({ initialActiveTabId: appDb.id })],
  parameters: { ipc: { connect_database: pending } },
};

export const ConnectionError: Story = {
  decorators: [withWorkspace({ initialActiveTabId: appDb.id })],
  parameters: {
    ipc: {
      connect_database: failWith(
        "error connecting to localhost:5432: connection refused",
      ),
    },
  },
};

export const MongoQuery: Story = {
  decorators: [
    withWorkspace({
      tree: [mongoDb],
      initialActiveTabId: mongoDb.id,
      ...connectedTo(mongoDb),
    }),
  ],
};

export const SettingsSection: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
  ],
  render: () => (
    <>
      <DatabaseCard />
      <RunOnMount run={(workspace) => workspace.setDatabaseTab("settings")} />
    </>
  ),
};

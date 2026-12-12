import type { Meta, StoryObj } from "@storybook/react-vite";
import { SettingsTab } from "@/components/workspace/settings-tab";
import {
  adminDb,
  appDb,
  connectedTo,
  mongoDb,
  withDatabase,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/SettingsTab",
  component: SettingsTab,
  tags: ["autodocs"],
  decorators: [withFrame("h-[40rem] w-[56rem] overflow-auto border")],
} satisfies Meta<typeof SettingsTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const PostgresConnected: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
  ],
};

export const ReadOnlyWithAccent: Story = {
  decorators: [
    withWorkspace({
      tree: withDatabase({ ...adminDb, readOnly: true, manualCommit: true }),
      initialActiveTabId: adminDb.id,
    }),
  ],
};

export const MongoDB: Story = {
  decorators: [
    withWorkspace({ tree: [mongoDb], initialActiveTabId: mongoDb.id }),
  ],
};

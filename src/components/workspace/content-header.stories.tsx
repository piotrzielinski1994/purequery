import type { Meta, StoryObj } from "@storybook/react-vite";
import { ContentHeader } from "@/components/workspace/content-header";
import { SETTINGS_TAB_ID } from "@/lib/workspace/model";
import {
  appDb,
  connectedTo,
  manualCommitAppDb,
  withDatabase,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/ContentHeader",
  component: ContentHeader,
  tags: ["autodocs"],
  decorators: [withFrame("w-[56rem] border")],
} satisfies Meta<typeof ContentHeader>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SingleTab: Story = {
  decorators: [withWorkspace({ initialActiveTabId: appDb.id })],
};

export const ManyTabs: Story = {
  decorators: [
    withWorkspace({
      initialOpenTabIds: [
        appDb.id,
        "tbl-users",
        "tbl-orders",
        "db-admin",
        SETTINGS_TAB_ID,
      ],
      initialActiveTabId: "tbl-users",
    }),
  ],
};

export const OpenTransaction: Story = {
  decorators: [
    withWorkspace({
      tree: withDatabase(manualCommitAppDb),
      initialActiveTabId: manualCommitAppDb.id,
      ...connectedTo(manualCommitAppDb),
    }),
  ],
  parameters: { ipc: { transaction_state: () => true } },
};

export const NoTabs: Story = {
  decorators: [withWorkspace()],
};

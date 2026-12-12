import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Content } from "@/components/workspace/content";
import { SETTINGS_TAB_ID } from "@/lib/workspace/model";
import {
  appDb,
  connectedTo,
  RunOnMount,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/Content",
  component: Content,
  tags: ["autodocs"],
  decorators: [withFrame("h-[36rem] w-[64rem] border")],
} satisfies Meta<typeof Content>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DatabaseTab: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
  ],
};

export const TableTab: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: "tbl-users", ...connectedTo(appDb) }),
  ],
};

export const SettingsTab: Story = {
  decorators: [withWorkspace({ initialActiveTabId: SETTINGS_TAB_ID })],
};

export const SplitPanes: Story = {
  decorators: [
    withWorkspace({
      initialOpenTabIds: [appDb.id, "tbl-users"],
      initialActiveTabId: "tbl-users",
      ...connectedTo(appDb),
    }),
  ],
  render: () => (
    <>
      <Content />
      <RunOnMount
        run={(workspace) => {
          workspace.splitPane("horizontal");
          workspace.openNode(appDb.id);
        }}
      />
    </>
  ),
};

export const NoWorkspace: Story = {
  decorators: [withWorkspace({ tree: [], onOpenWorkspace: fn() })],
};

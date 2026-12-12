import type { Meta, StoryObj } from "@storybook/react-vite";
import { expandedToAppDb } from "@/components/workspace/__tests__/fixtures";
import { SidebarTree } from "@/components/workspace/sidebar-tree";
import {
  adminDb,
  appDb,
  connectedTo,
  RunOnMount,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/SidebarTree",
  component: SidebarTree,
  tags: ["autodocs"],
  decorators: [withFrame("flex h-[28rem] w-72 flex-col border bg-muted/30")],
} satisfies Meta<typeof SidebarTree>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {
  decorators: [withWorkspace()],
};

export const ExpandedAndConnected: Story = {
  decorators: [
    withWorkspace({
      initialExpandedIds: [...expandedToAppDb, appDb.id],
      initialActiveTabId: "tbl-users",
      ...connectedTo(appDb),
    }),
  ],
};

export const MultiSelection: Story = {
  decorators: [
    withWorkspace({
      initialExpandedIds: [...expandedToAppDb, "folder-staging"],
    }),
  ],
  render: () => (
    <>
      <SidebarTree />
      <RunOnMount
        run={(workspace) => {
          workspace.selectInTree(appDb.id, "replace");
          workspace.selectInTree(adminDb.id, "toggle");
        }}
      />
    </>
  ),
};

export const Empty: Story = {
  decorators: [withWorkspace({ tree: [] })],
};

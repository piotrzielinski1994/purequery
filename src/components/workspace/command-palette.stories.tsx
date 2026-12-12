import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { CommandPalette } from "@/components/workspace/command-palette";
import { appDb, connectedTo, withWorkspace } from "@/test/stories";

const meta = {
  title: "Workspace/CommandPalette",
  component: CommandPalette,
  tags: ["autodocs"],
  args: {
    open: true,
    onOpenChange: fn(),
    onNewFolder: fn(),
    onOpenWorkspace: fn(),
    onOpenSettings: fn(),
    onResizePanel: fn(),
    onPaneAction: fn(),
  },
} satisfies Meta<typeof CommandPalette>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DatabaseActive: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
  ],
};

export const TableActive: Story = {
  decorators: [
    withWorkspace({
      initialOpenTabIds: [appDb.id, "tbl-users"],
      initialActiveTabId: "tbl-users",
      ...connectedTo(appDb),
    }),
  ],
};

export const NoTabs: Story = {
  decorators: [withWorkspace()],
};

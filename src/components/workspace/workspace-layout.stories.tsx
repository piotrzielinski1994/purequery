import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { expandedToAppDb } from "@/components/workspace/__tests__/fixtures";
import { WorkspaceLayout } from "@/components/workspace/workspace-layout";
import {
  appDb,
  connectedTo,
  storyLogStream,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/WorkspaceLayout",
  component: WorkspaceLayout,
  tags: ["autodocs"],
  decorators: [withFrame("h-[40rem] w-[72rem] border")],
  args: { onOpenWorkspace: fn() },
} satisfies Meta<typeof WorkspaceLayout>;

export default meta;

type Story = StoryObj<typeof meta>;

const liveWorkspace = {
  initialExpandedIds: [...expandedToAppDb, appDb.id],
  initialOpenTabIds: [appDb.id, "tbl-users"],
  initialActiveTabId: "tbl-users",
  logStream: storyLogStream(),
  ...connectedTo(appDb),
};

export const Default: Story = {
  decorators: [withWorkspace(liveWorkspace)],
};

export const SidebarHidden: Story = {
  decorators: [withWorkspace({ ...liveWorkspace, initialSidebarHidden: true })],
};

export const QuickOpen: Story = {
  decorators: [withWorkspace({ ...liveWorkspace, initialQuickOpenOpen: true })],
};

export const EmptyWorkspace: Story = {
  decorators: [withWorkspace({ tree: [], consoleLines: [] })],
};

import type { Meta, StoryObj } from "@storybook/react-vite";
import { scratchDb } from "@/components/workspace/__tests__/fixtures";
import { ViewsTab } from "@/components/workspace/views-tab";
import { appDb, withFrame, withWorkspace } from "@/test/stories";

const meta = {
  title: "Workspace/ViewsTab",
  component: ViewsTab,
  tags: ["autodocs"],
  decorators: [withFrame("w-[48rem] border")],
} satisfies Meta<typeof ViewsTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithViews: Story = {
  decorators: [withWorkspace({ initialActiveTabId: appDb.id })],
};

export const NoViews: Story = {
  decorators: [withWorkspace({ initialActiveTabId: scratchDb.id })],
};

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Main } from "@/components/workspace/main";
import { appDb, connectedTo, withFrame, withWorkspace } from "@/test/stories";

const meta = {
  title: "Workspace/Main",
  component: Main,
  tags: ["autodocs"],
  decorators: [withFrame("h-[40rem] w-[64rem] border")],
} satisfies Meta<typeof Main>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithConsole: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: "tbl-users", ...connectedTo(appDb) }),
  ],
};

export const ConsoleHidden: Story = {
  decorators: [
    withWorkspace({
      initialActiveTabId: "tbl-users",
      initialConsoleHidden: true,
      ...connectedTo(appDb),
    }),
  ],
};

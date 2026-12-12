import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { SqlTab } from "@/components/workspace/sql-tab";
import {
  appDb,
  connectedTo,
  failWith,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const clickRun = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const run = await within(canvasElement).findByRole("button", {
    name: /^run/i,
  });
  await userEvent.click(run);
};

const meta = {
  title: "Workspace/SqlTab",
  component: SqlTab,
  tags: ["autodocs"],
  decorators: [withFrame("flex h-[28rem] w-[64rem] flex-col border")],
} satisfies Meta<typeof SqlTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  decorators: [withWorkspace({ initialActiveTabId: appDb.id })],
};

export const Connected: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
  ],
};

export const WithResults: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
  ],
  play: clickRun,
};

export const QueryError: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
  ],
  parameters: {
    ipc: { execute_sql: failWith('syntax error at or near "SELEC"') },
  },
  play: clickRun,
};

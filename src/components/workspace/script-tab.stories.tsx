import type { Meta, StoryObj } from "@storybook/react-vite";
import { scratchDb } from "@/components/workspace/__tests__/fixtures";
import { ScriptTab } from "@/components/workspace/script-tab";
import {
  appDb,
  connectedTo,
  mongoDb,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/ScriptTab",
  component: ScriptTab,
  tags: ["autodocs"],
  decorators: [withFrame("flex h-[28rem] w-[64rem] flex-col border")],
} satisfies Meta<typeof ScriptTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Postgres: Story = {
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
  ],
};

export const MongoDB: Story = {
  decorators: [
    withWorkspace({
      tree: [mongoDb],
      initialActiveTabId: mongoDb.id,
      ...connectedTo(mongoDb),
    }),
  ],
};

export const NoSavedScripts: Story = {
  decorators: [withWorkspace({ initialActiveTabId: scratchDb.id })],
};

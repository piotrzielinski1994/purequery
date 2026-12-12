import type { Meta, StoryObj } from "@storybook/react-vite";
import { ObjectTab } from "@/components/workspace/object-tab";
import {
  appDb,
  connectedTo,
  failWith,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/ObjectTab",
  component: ObjectTab,
  tags: ["autodocs"],
  decorators: [
    withWorkspace({ initialActiveTabId: appDb.id, ...connectedTo(appDb) }),
    withFrame("flex h-80 w-[56rem] flex-col border"),
  ],
  args: { kind: "function" },
} satisfies Meta<typeof ObjectTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Functions: Story = {};

export const Triggers: Story = {
  args: { kind: "trigger" },
};

export const Disconnected: Story = {
  decorators: [withWorkspace({ initialActiveTabId: appDb.id })],
};

export const LoadError: Story = {
  parameters: {
    ipc: {
      fetch_database_objects: failWith("permission denied for schema public"),
    },
  },
};

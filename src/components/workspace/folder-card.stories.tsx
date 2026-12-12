import type { Meta, StoryObj } from "@storybook/react-vite";
import { FolderCard } from "@/components/workspace/folder-card";
import { fixtureTree, withFrame, withWorkspace } from "@/test/stories";

const STAGING = "folder-staging";

const meta = {
  title: "Workspace/FolderCard",
  component: FolderCard,
  tags: ["autodocs"],
  decorators: [withFrame("h-[24rem] w-[48rem] border")],
} satisfies Meta<typeof FolderCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithEnv: Story = {
  decorators: [
    withWorkspace({
      tree: fixtureTree.map((node) =>
        node.id === STAGING && node.kind === "folder"
          ? { ...node, dotenv: "API_HOST=staging.local\nAPI_TOKEN=secret" }
          : node,
      ),
      initialOpenTabIds: [STAGING],
      initialActiveTabId: STAGING,
    }),
  ],
};

export const Empty: Story = {
  decorators: [
    withWorkspace({
      initialOpenTabIds: [STAGING],
      initialActiveTabId: STAGING,
    }),
  ],
};

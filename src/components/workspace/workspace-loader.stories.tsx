import { createNoopFolderPicker } from "@pziel/pureui";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { WorkspaceLoader } from "@/components/workspace/workspace-loader";
import { DEMO_WORKSPACE_PATH, demoFiles } from "@/lib/workspace/demo-seed";
import { createInMemoryWorkspaceFs } from "@/lib/workspace/in-memory-fs";
import { storyLogStream, withFrame } from "@/test/stories";

const meta = {
  title: "Workspace/WorkspaceLoader",
  component: WorkspaceLoader,
  tags: ["autodocs"],
  decorators: [withFrame("h-[40rem] w-[72rem] border")],
  args: {
    fs: createInMemoryWorkspaceFs({ [DEMO_WORKSPACE_PATH]: demoFiles() }),
    picker: createNoopFolderPicker(),
    logStream: storyLogStream(),
  },
} satisfies Meta<typeof WorkspaceLoader>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DemoWorkspace: Story = {
  parameters: { settings: { workspacePath: DEMO_WORKSPACE_PATH } },
};

export const NoWorkspaceOpen: Story = {};

export const FreshFolder: Story = {
  parameters: { settings: { workspacePath: "C:/work/new-workspace" } },
};

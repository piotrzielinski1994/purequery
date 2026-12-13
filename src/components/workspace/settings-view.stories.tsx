import type { Meta, StoryObj } from "@storybook/react-vite";
import { SettingsView } from "@/components/workspace/settings-view";
import { withFrame, withWorkspace } from "@/test/stories";

const meta = {
  title: "Workspace/SettingsView",
  component: SettingsView,
  tags: ["autodocs"],
  decorators: [withFrame("h-[40rem] w-[56rem] border"), withWorkspace()],
} satisfies Meta<typeof SettingsView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const EnvSectionOpen: Story = {
  parameters: { settings: { settingsSection: "env" } },
};

export const CustomizedShortcuts: Story = {
  parameters: {
    settings: {
      rowLimit: 100,
      shortcuts: { "run-query": ["Mod+Shift+Enter"] },
    },
  },
};

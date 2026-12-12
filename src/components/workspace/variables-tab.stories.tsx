import type { Meta, StoryObj } from "@storybook/react-vite";
import { VariablesTab } from "@/components/workspace/variables-tab";
import { appDb, withDatabase, withFrame, withWorkspace } from "@/test/stories";

const meta = {
  title: "Workspace/VariablesTab",
  component: VariablesTab,
  tags: ["autodocs"],
  decorators: [withFrame("w-[48rem] border")],
} satisfies Meta<typeof VariablesTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithVariables: Story = {
  decorators: [
    withWorkspace({
      tree: withDatabase({
        ...appDb,
        variables: [
          { name: "team", value: "10" },
          { name: "since", value: "'2026-01-01'" },
        ],
      }),
      initialActiveTabId: appDb.id,
    }),
  ],
};

export const Empty: Story = {
  decorators: [withWorkspace({ initialActiveTabId: appDb.id })],
};

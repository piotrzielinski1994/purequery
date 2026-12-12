import type { Meta, StoryObj } from "@storybook/react-vite";
import { KeyValueGrid } from "@/components/workspace/key-value-grid";
import { withFrame } from "@/test/stories";

const meta = {
  title: "Workspace/KeyValueGrid",
  component: KeyValueGrid,
  tags: ["autodocs"],
  decorators: [withFrame("w-[48rem] border")],
  args: { onChange: () => {} },
} satisfies Meta<typeof KeyValueGrid>;

export default meta;

type Story = StoryObj<typeof meta>;

export const EnvKeys: Story = {
  args: {
    keyLabel: "key",
    initialRows: [
      { name: "DB_HOST", value: "localhost" },
      { name: "DB_PASSWORD", value: "secret" },
    ],
  },
};

export const Empty: Story = {
  args: { keyLabel: "name", initialRows: [] },
};

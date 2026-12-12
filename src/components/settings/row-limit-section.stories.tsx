import type { Meta, StoryObj } from "@storybook/react-vite";
import { RowLimitSection } from "@/components/settings/row-limit-section";
import { withFrame } from "@/test/stories";

const meta = {
  title: "Settings/RowLimitSection",
  component: RowLimitSection,
  tags: ["autodocs"],
  decorators: [withFrame("w-[40rem] p-4")],
} satisfies Meta<typeof RowLimitSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const CustomLimit: Story = {
  parameters: { settings: { rowLimit: 50 } },
};

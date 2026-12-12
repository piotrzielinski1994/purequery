import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { HorizontalSplit } from "@/components/workspace/horizontal-split";
import { withFrame } from "@/test/stories";

const pane = (label: string) => (
  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
    {label}
  </div>
);

const meta = {
  title: "Workspace/HorizontalSplit",
  component: HorizontalSplit,
  tags: ["autodocs"],
  decorators: [withFrame("h-72 w-[48rem] border")],
  args: {
    left: pane("Editor"),
    right: pane("Results"),
    ariaLabel: "Resize editor and results",
    className: "h-full",
    onLeftPercentChange: fn(),
  },
} satisfies Meta<typeof HorizontalSplit>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SideBySide: Story = {};

export const Stacked: Story = {
  args: { orientation: "vertical" },
};

export const NarrowLeft: Story = {
  args: { initialLeftPercent: 25 },
};

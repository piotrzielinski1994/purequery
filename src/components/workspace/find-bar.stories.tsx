import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { FindBar } from "@/components/workspace/find-bar";
import { withFrame } from "@/test/stories";

const meta = {
  title: "Workspace/FindBar",
  component: FindBar,
  tags: ["autodocs"],
  decorators: [withFrame("w-[32rem] border")],
  args: {
    query: "ada",
    onQueryChange: fn(),
    activeIndex: 1,
    total: 3,
    onNext: fn(),
    onPrev: fn(),
    onClose: fn(),
    onSubmit: fn(),
    autoFocus: false,
  },
} satisfies Meta<typeof FindBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithMatches: Story = {};

export const NoMatches: Story = {
  args: { query: "zzz", activeIndex: 0, total: 0 },
};

export const EmptyQuery: Story = {
  args: { query: "", activeIndex: 0, total: 0 },
};

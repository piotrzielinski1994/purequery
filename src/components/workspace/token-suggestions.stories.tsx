import type { Meta, StoryObj } from "@storybook/react-vite";
import { TokenSuggestionList } from "@/components/workspace/token-suggestions";
import { withFrame } from "@/test/stories";

const meta = {
  title: "Workspace/TokenSuggestionList",
  component: TokenSuggestionList,
  tags: ["autodocs"],
  decorators: [withFrame("relative h-64 w-[32rem]")],
  args: {
    id: "token-suggestions",
    activeIndex: 0,
    onPick: () => {},
    onActivate: () => {},
    candidates: [
      {
        name: "process.env.DB_PASSWORD",
        kind: "dotenv",
        source: "billing/.env",
      },
      { name: "process.env.DB_HOST", kind: "dotenv", source: ".env" },
    ],
  },
} satisfies Meta<typeof TokenSuggestionList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DotenvKeys: Story = {};

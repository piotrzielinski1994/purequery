import type { Meta, StoryObj } from "@storybook/react-vite";
import { HighlightedInput } from "@/components/workspace/highlighted-input";
import type { EnvMap } from "@/lib/workspace/dotenv";
import { withFrame, withWorkspace } from "@/test/stories";

const env: EnvMap = new Map([
  ["DB_HOST", { value: "localhost", source: ".env", folderId: null }],
  [
    "DB_PASSWORD",
    { value: "secret", source: "billing/.env", folderId: "folder-billing" },
  ],
]);

const meta = {
  title: "Workspace/HighlightedInput",
  component: HighlightedInput,
  tags: ["autodocs"],
  decorators: [withWorkspace(), withFrame("relative h-9 w-[32rem] border")],
  args: {
    onChange: () => {},
    ariaLabel: "value",
    className:
      "h-9 w-full bg-background px-2 font-mono text-xs outline-none placeholder:text-muted-foreground",
  },
} satisfies Meta<typeof HighlightedInput>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DefinedToken: Story = {
  args: { value: "{{process.env.DB_HOST}}:5432", highlight: { env } },
};

export const UndefinedToken: Story = {
  args: { value: "{{process.env.NOPE}}", highlight: { env } },
};

export const Plain: Story = {
  args: { value: "{{process.env.DB_HOST}}" },
};

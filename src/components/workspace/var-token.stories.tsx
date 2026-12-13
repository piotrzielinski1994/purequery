import type { Meta, StoryObj } from "@storybook/react-vite";
import { TokenHighlight } from "@/components/workspace/var-token";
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
  title: "Workspace/TokenHighlight",
  component: TokenHighlight,
  tags: ["autodocs"],
  decorators: [withWorkspace(), withFrame("p-6 font-mono text-xs")],
  args: { env },
} satisfies Meta<typeof TokenHighlight>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Defined: Story = {
  args: { text: "postgres://{{process.env.DB_HOST}}:5432" },
};

export const Unresolved: Story = {
  args: { text: "{{process.env.NOPE}}" },
};

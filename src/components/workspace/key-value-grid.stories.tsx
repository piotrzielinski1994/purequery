import type { Meta, StoryObj } from "@storybook/react-vite";
import { KeyValueGrid } from "@/components/workspace/key-value-grid";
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
    rows: [
      { name: "DB_HOST", value: "localhost" },
      { name: "DB_PASSWORD", value: "secret" },
    ],
  },
};

export const EnvTokens: Story = {
  decorators: [withWorkspace()],
  args: {
    keyLabel: "key",
    highlight: { env },
    rows: [
      { name: "URL", value: "postgres://{{process.env.DB_HOST}}:5432" },
      { name: "PASS", value: "{{process.env.DB_PASSWORD}}" },
      { name: "MISSING", value: "{{process.env.NOPE}}" },
    ],
  },
};

export const Empty: Story = {
  args: { keyLabel: "name", rows: [] },
};

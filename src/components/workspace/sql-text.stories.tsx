import type { Meta, StoryObj } from "@storybook/react-vite";
import { SqlText } from "@/components/workspace/sql-text";
import { withFrame } from "@/test/stories";

const meta = {
  title: "Workspace/SqlText",
  component: SqlText,
  tags: ["autodocs"],
  decorators: [withFrame("w-[40rem] p-3 font-mono text-xs")],
  args: {
    sql: "SELECT id, name FROM users WHERE id = 42 AND name <> 'Ada'",
  },
} satisfies Meta<typeof SqlText>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Select: Story = {};

export const Mutation: Story = {
  args: {
    sql: 'UPDATE "public"."users" SET "email" = \'ada@kernel.org\' WHERE "id" = 1',
  },
};

export const MultiLineWithComment: Story = {
  args: {
    className: "block whitespace-pre-wrap",
    sql: "-- weekly signups\nSELECT date_trunc('week', created_at) AS week, count(*)\nFROM users\nGROUP BY 1\nORDER BY 1 DESC\nLIMIT 10;",
  },
};

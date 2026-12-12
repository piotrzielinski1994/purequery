import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { fn } from "storybook/test";
import { SqlEditor } from "@/components/workspace/sql-editor";
import { STORY_SCHEMA, withFrame } from "@/test/stories";

function SqlEditorDemo(props: ComponentProps<typeof SqlEditor>) {
  const [value, setValue] = useState(props.value);
  return (
    <SqlEditor
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
        props.onChange(next);
      }}
    />
  );
}

const meta = {
  title: "Workspace/SqlEditor",
  component: SqlEditor,
  tags: ["autodocs"],
  decorators: [withFrame("flex h-64 w-[40rem] flex-col border")],
  args: {
    value:
      "SELECT id, name, email\nFROM users\nWHERE team_id = {{team}}\n  AND created_at > {{since}}\nORDER BY created_at DESC;",
    onChange: fn(),
    onSubmit: fn(),
    onSave: fn(),
    engine: "postgres",
    schema: STORY_SCHEMA,
    variables: [{ name: "team", value: "10" }],
    onEditVariable: fn(),
  },
  render: (args) => <SqlEditorDemo {...args} />,
} satisfies Meta<typeof SqlEditor>;

export default meta;

type Story = StoryObj<typeof meta>;

export const PostgresWithVariables: Story = {};

export const MongoQuery: Story = {
  args: {
    engine: "mongodb",
    schema: [],
    collections: ["sessions", "events"],
    variables: [],
    value: 'db.sessions.find({"active": true, "user_id": {"$oid": "64b7"}})',
  },
};

export const SingleLineFilter: Story = {
  decorators: [withFrame("w-[40rem] border")],
  args: {
    singleLine: true,
    value: "",
    defaultTable: "users",
    placeholder: "WHERE ...",
    ariaLabel: "Filter",
    variables: undefined,
  },
};

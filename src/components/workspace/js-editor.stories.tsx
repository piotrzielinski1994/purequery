import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { fn } from "storybook/test";
import { JsEditor } from "@/components/workspace/js-editor";
import { STORY_SCHEMA, withFrame } from "@/test/stories";

function JsEditorDemo(props: ComponentProps<typeof JsEditor>) {
  const [value, setValue] = useState(props.value);
  return (
    <JsEditor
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
  title: "Workspace/JsEditor",
  component: JsEditor,
  tags: ["autodocs"],
  decorators: [withFrame("flex h-64 w-[40rem] flex-col border")],
  args: {
    value:
      'const users = await db.query("SELECT id, name FROM users");\nconsole.log(users.length);\nreturn { header: ["id", "name"], rows: users.map((u) => [u.id, u.name]) };',
    onChange: fn(),
    onSubmit: fn(),
    onSave: fn(),
    engine: "postgres",
    schema: STORY_SCHEMA,
  },
  render: (args) => <JsEditorDemo {...args} />,
} satisfies Meta<typeof JsEditor>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Postgres: Story = {};

export const MongoDB: Story = {
  args: {
    engine: "mongodb",
    schema: [],
    collections: ["sessions", "events"],
    value:
      'const active = await db.find("sessions", { active: true });\nprint(active.length);',
  },
};

export const Empty: Story = {
  args: { value: "" },
};

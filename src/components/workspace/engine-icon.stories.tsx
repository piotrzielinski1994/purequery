import type { Meta, StoryObj } from "@storybook/react-vite";
import { EngineIcon } from "@/components/workspace/engine-icon";
import type { DbEngine } from "@/lib/workspace/model";

const ENGINES: DbEngine[] = [
  "postgres",
  "mysql",
  "sqlite",
  "mongodb",
  "sqlserver",
  "dynamodb",
];

const meta = {
  title: "Workspace/EngineIcon",
  component: EngineIcon,
  tags: ["autodocs"],
  args: { engine: "postgres", className: "size-6 text-muted-foreground" },
  argTypes: { engine: { control: "select", options: ENGINES } },
} satisfies Meta<typeof EngineIcon>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Postgres: Story = {};

export const AllEngines: Story = {
  render: (args) => (
    <ul className="flex flex-col gap-2 text-sm">
      {ENGINES.map((engine) => (
        <li key={engine} className="flex items-center gap-2">
          <EngineIcon {...args} engine={engine} className="size-4" />
          <span className="font-mono">{engine}</span>
        </li>
      ))}
    </ul>
  ),
};

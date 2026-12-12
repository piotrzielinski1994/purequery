import type { Meta, StoryObj } from "@storybook/react-vite";
import { StructureView } from "@/components/workspace/structure-view";
import { STORY_STRUCTURE, withFrame } from "@/test/stories";

const meta = {
  title: "Workspace/StructureView",
  component: StructureView,
  tags: ["autodocs"],
  decorators: [withFrame("w-[56rem] border")],
  args: { structure: STORY_STRUCTURE, engine: "postgres" },
} satisfies Meta<typeof StructureView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Postgres: Story = {};

export const MongoIndexesOnly: Story = {
  args: {
    engine: "mongodb",
    structure: {
      columns: [],
      foreignKeys: [],
      constraints: [],
      indexes: [
        { name: "_id_", columns: ["_id"], isUnique: true, isPrimary: true },
        {
          name: "user_id_1",
          columns: ["user_id"],
          isUnique: false,
          isPrimary: false,
        },
      ],
    },
  },
};

export const EmptySections: Story = {
  args: {
    structure: { columns: [], indexes: [], foreignKeys: [], constraints: [] },
  },
};

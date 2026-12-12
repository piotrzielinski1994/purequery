import { DndContext } from "@dnd-kit/core";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { DeleteRequestProvider } from "@/components/workspace/delete-request-context";
import {
  TreeDndProvider,
  type TreeDndState,
} from "@/components/workspace/tree-dnd";
import { TreeRow } from "@/components/workspace/tree-row";
import {
  appDb,
  connectedTo,
  fixtureTree,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const NO_DRAG: TreeDndState = { activeId: null, indicator: null };

const withTree: Decorator = (Story, context) => (
  <DeleteRequestProvider value={fn()}>
    <DndContext>
      <TreeDndProvider
        value={(context.parameters.dnd as TreeDndState | undefined) ?? NO_DRAG}
      >
        <ul role="tree" aria-label="Navigator">
          <Story />
        </ul>
      </TreeDndProvider>
    </DndContext>
  </DeleteRequestProvider>
);

const meta = {
  title: "Workspace/TreeRow",
  component: TreeRow,
  tags: ["autodocs"],
  decorators: [
    withTree,
    withWorkspace({
      initialExpandedIds: ["folder-prod", "folder-team", appDb.id],
      ...connectedTo(appDb),
    }),
    withFrame("w-72 border bg-muted/30"),
  ],
  args: { node: fixtureTree[0], depth: 0 },
} satisfies Meta<typeof TreeRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ExpandedFolder: Story = {};

export const ConnectedDatabase: Story = {
  args: { node: appDb },
};

export const CollapsedFolder: Story = {
  args: { node: fixtureTree[1] },
};

export const DropInsideCue: Story = {
  parameters: {
    dnd: {
      activeId: "db-scratch",
      indicator: { overId: "folder-prod", position: "inside" },
    },
  },
};

export const DropBeforeCue: Story = {
  args: { node: appDb },
  parameters: {
    dnd: {
      activeId: "db-scratch",
      indicator: { overId: appDb.id, position: "before" },
    },
  },
};

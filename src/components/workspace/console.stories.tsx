import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { Console } from "@/components/workspace/console";
import {
  RunOnMount,
  storyLogStream,
  withFrame,
  withWorkspace,
} from "@/test/stories";

const meta = {
  title: "Workspace/Console",
  component: Console,
  tags: ["autodocs"],
  decorators: [withFrame("h-64 w-[56rem] border")],
} satisfies Meta<typeof Console>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ScriptOutput: Story = {
  decorators: [
    withWorkspace({
      consoleLines: [
        "[12:00:01] 5 users loaded",
        "[12:00:02] team 10 -> 2 users",
        '[error] db.query: relation "teams" does not exist',
      ],
    }),
  ],
};

export const History: Story = {
  decorators: [withWorkspace()],
  render: () => (
    <>
      <Console />
      <RunOnMount
        run={(workspace) => {
          workspace.addHistoryEntry({
            id: "h-1",
            sql: "SELECT id, name, email FROM users",
            status: "success",
            message: "SELECT 5 in 12ms",
            at: "09:00:02",
          });
          workspace.addHistoryEntry({
            id: "h-2",
            sql: "SELEC * FROM users",
            status: "error",
            message: 'syntax error at or near "SELEC"',
            at: "09:00:09",
          });
        }}
      />
    </>
  ),
};

export const PendingChanges: Story = {
  decorators: [withWorkspace()],
  render: () => (
    <>
      <Console />
      <RunOnMount
        run={(workspace) => {
          workspace.upsertPendingEdit({
            id: "edit-1",
            kind: "cell",
            tableId: "tbl-users",
            tableName: "users",
            sql: "UPDATE users SET email = 'linus@kernel.org' WHERE id = 2",
            column: "email",
            rowIndex: 1,
            pkValue: "2",
            oldValue: "linus@example.com",
            newValue: "linus@kernel.org",
          });
          workspace.upsertPendingEdit({
            id: "edit-2",
            kind: "delete",
            tableId: "tbl-users",
            tableName: "users",
            sql: "DELETE FROM users WHERE id = 4",
            pkColumn: "id",
            pkValue: "4",
          });
        }}
      />
    </>
  ),
};

export const ApplicationLogs: Story = {
  decorators: [withWorkspace({ logStream: storyLogStream() })],
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("tab", { name: /^logs/i }),
    );
  },
};

export const Empty: Story = {
  decorators: [withWorkspace({ consoleLines: [] })],
};

import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useRef } from "react";
import { CloseConfirmDialog } from "@/components/workspace/close-confirm-dialog";
import {
  type CloseKind,
  useWorkspace,
} from "@/components/workspace/workspace-context";
import { withWorkspace } from "@/test/stories";

const STAGING = "folder-staging";

function PendingClose({
  canSave,
  kind = "one",
}: {
  canSave: boolean;
  kind?: CloseKind;
}) {
  const { registerActiveEditor, dirtyTabIds, requestClose } = useWorkspace();
  const hasAsked = useRef(false);
  useEffect(() => {
    registerActiveEditor({
      scope: { kind: "folder", id: STAGING },
      isDirty: true,
      canSave,
      save: () => {},
    });
  }, [canSave, registerActiveEditor]);
  useEffect(() => {
    if (hasAsked.current || !dirtyTabIds.has(STAGING)) {
      return;
    }
    hasAsked.current = true;
    requestClose([STAGING], () => {}, kind);
  }, [dirtyTabIds, kind, requestClose]);
  return null;
}

const meta = {
  title: "Workspace/CloseConfirmDialog",
  component: CloseConfirmDialog,
  tags: ["autodocs"],
} satisfies Meta<typeof CloseConfirmDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DirtyFolderEnv: Story = {
  decorators: [
    (Story) => (
      <>
        <PendingClose canSave />
        <Story />
      </>
    ),
    withWorkspace({
      initialOpenTabIds: [STAGING],
      initialActiveTabId: STAGING,
    }),
  ],
};

export const Unsaveable: Story = {
  decorators: [
    (Story) => (
      <>
        <PendingClose canSave={false} />
        <Story />
      </>
    ),
    withWorkspace({
      initialOpenTabIds: [STAGING],
      initialActiveTabId: STAGING,
    }),
  ],
};

export const CloseOthers: Story = {
  decorators: [
    (Story) => (
      <>
        <PendingClose canSave kind="others" />
        <Story />
      </>
    ),
    withWorkspace({
      initialOpenTabIds: [STAGING],
      initialActiveTabId: STAGING,
    }),
  ],
};

export const CloseAll: Story = {
  decorators: [
    (Story) => (
      <>
        <PendingClose canSave kind="all" />
        <Story />
      </>
    ),
    withWorkspace({
      initialOpenTabIds: [STAGING],
      initialActiveTabId: STAGING,
    }),
  ],
};

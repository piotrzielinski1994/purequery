import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pziel/pureui";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { SETTINGS_TAB_ID } from "@/lib/workspace/model";

export function CloseConfirmDialog() {
  const {
    pendingClose,
    popupCanSave,
    nodesById,
    confirmPendingClose,
    savePendingClose,
    cancelPendingClose,
  } = useWorkspace();

  const isOpen = pendingClose !== null;
  const name =
    pendingClose === null
      ? ""
      : pendingClose.tabId === SETTINGS_TAB_ID
        ? "Settings"
        : (nodesById.get(pendingClose.tabId)?.name ?? pendingClose.tabId);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) {
          cancelPendingClose();
        }
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Unsaved changes</DialogTitle>
          <DialogDescription>
            {isOpen ? `${name} has unsaved changes.` : ""}
            {!popupCanSave &&
              " The workspace folder could not be read, so Save is off."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            disabled={!popupCanSave}
            onClick={savePendingClose}
          >
            Save
          </Button>
          <Button type="button" variant="outline" onClick={cancelPendingClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={confirmPendingClose}
          >
            Discard
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

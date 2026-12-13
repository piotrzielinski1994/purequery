import { ScrollArea, useIsPaneFocused } from "@pziel/pureui";
import { useEffect, useRef, useState } from "react";
import { KeyValueGrid } from "@/components/workspace/key-value-grid";
import { Tab, TabBar } from "@/components/workspace/tab-bar";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { dotenvRows, serializeDotenv } from "@/lib/workspace/dotenv";

export function FolderCard() {
  const { activeNode } = useWorkspace();

  if (activeNode?.kind !== "folder") {
    return null;
  }
  return (
    <div className="flex h-full flex-col">
      <TabBar ariaLabel="Folder sections">
        <Tab isActive onSelect={() => {}}>
          Env
        </Tab>
      </TabBar>
      <ScrollArea className="min-h-0 flex-1">
        <FolderEnvEditor
          id={activeNode.id}
          saved={activeNode.dotenv ?? activeNode.strayDotenv ?? ""}
        />
      </ScrollArea>
    </div>
  );
}

function FolderEnvEditor({ id, saved }: { id: string; saved: string }) {
  const { setFolderEnv, registerActiveEditor, envFor } = useWorkspace();
  const seedKey = `${id}:${saved}`;
  const [rows, setRows] = useState(() => dotenvRows(saved));
  const [seed, setSeed] = useState(seedKey);
  if (seed !== seedKey) {
    setSeed(seedKey);
    setRows(dotenvRows(saved));
  }

  const isDirty = serializeDotenv(rows) !== serializeDotenv(dotenvRows(saved));
  const isPaneFocused = useIsPaneFocused();

  const behaviorRef = useRef({ rows, setFolderEnv });
  useEffect(() => {
    behaviorRef.current = { rows, setFolderEnv };
  });

  useEffect(() => {
    if (!isPaneFocused) {
      return;
    }
    registerActiveEditor({
      scope: { kind: "folder", id },
      isDirty,
      canSave: true,
      save: () =>
        behaviorRef.current.setFolderEnv(id, behaviorRef.current.rows),
    });
    return () => registerActiveEditor(null);
  }, [id, isDirty, isPaneFocused, registerActiveEditor]);

  return (
    <KeyValueGrid
      rows={rows}
      keyLabel="key"
      onChange={setRows}
      highlight={{ env: envFor(id) }}
    />
  );
}

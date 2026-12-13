import { ScrollArea } from "@pziel/pureui";
import { KeyValueGrid } from "@/components/workspace/key-value-grid";
import { Tab, TabBar } from "@/components/workspace/tab-bar";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { dotenvRows } from "@/lib/workspace/dotenv";

export function FolderCard() {
  const { activeNode, setFolderEnv } = useWorkspace();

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
        <KeyValueGrid
          key={activeNode.id}
          initialRows={dotenvRows(
            activeNode.dotenv ?? activeNode.strayDotenv ?? "",
          )}
          keyLabel="key"
          onChange={(rows) => setFolderEnv(activeNode.id, rows)}
        />
      </ScrollArea>
    </div>
  );
}

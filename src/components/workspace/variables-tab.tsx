import { KeyValueGrid } from "@/components/workspace/key-value-grid";
import { useWorkspace } from "@/components/workspace/workspace-context";

// The per-database Variables tab: an editable name/value grid. Referenced in the SQL/Query editor as
// `{{name}}` and substituted verbatim on Run. Adapted from requi's EditableKeyValueTable (minus the
// enable toggle and the {{var}} value-highlight - purequery has no environment cascade). Each edit commits
// to the provider immediately (setDatabaseVariables), riding the existing tree-persist effect. A
// trailing blank row always shows; typing into it materializes the row + a fresh blank; a blank-name
// row is dropped on commit.
export function VariablesTab() {
  const { activeNode, setDatabaseVariables } = useWorkspace();

  if (activeNode?.kind !== "database") {
    return null;
  }
  return (
    <KeyValueGrid
      key={activeNode.id}
      initialRows={activeNode.variables}
      keyLabel="name"
      onChange={(rows) => setDatabaseVariables(activeNode.id, rows)}
    />
  );
}

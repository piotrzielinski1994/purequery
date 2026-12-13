import { Button } from "@pziel/pureui";
import { useState } from "react";
import { KeyValueGrid } from "@/components/workspace/key-value-grid";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { dotenvRows, serializeDotenv } from "@/lib/workspace/dotenv";

export function EnvSection() {
  const { rootEnvText } = useWorkspace();

  if (rootEnvText === null) {
    return null;
  }
  return <RootEnvEditor rootEnvText={rootEnvText} />;
}

function RootEnvEditor({ rootEnvText }: { rootEnvText: string }) {
  const { saveRootEnv, isRootEnvReadable } = useWorkspace();
  const [rows, setRows] = useState(() => dotenvRows(rootEnvText));
  const [isSaving, setIsSaving] = useState(false);
  const text = serializeDotenv(rows);
  const isDirty = text !== serializeDotenv(dotenvRows(rootEnvText));

  const save = async () => {
    setIsSaving(true);
    await saveRootEnv(text);
    setIsSaving(false);
  };

  return (
    <section className="flex flex-col gap-1">
      <h2 className="text-lg font-medium">Workspace .env</h2>
      <p className="text-sm text-muted-foreground">
        Root KEY=value pairs; referenced as {"{{process.env.KEY}}"}.
      </p>
      <div className="mt-2 flex max-w-3xl flex-col gap-2">
        <KeyValueGrid
          initialRows={dotenvRows(rootEnvText)}
          keyLabel="key"
          onChange={setRows}
        />
        {!isRootEnvReadable && (
          <p className="text-sm text-muted-foreground">
            The workspace folder could not be read, so Save is off to keep the
            existing .env.
          </p>
        )}
        <Button
          size="sm"
          className="w-fit"
          disabled={!isDirty || isSaving || !isRootEnvReadable}
          onClick={save}
        >
          Save
        </Button>
      </div>
    </section>
  );
}

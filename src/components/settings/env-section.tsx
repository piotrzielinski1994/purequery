import { useIsPaneFocused } from "@pziel/pureui";
import { useEffect, useRef, useState } from "react";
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
  const { saveRootEnv, isRootEnvReadable, registerActiveEditor } =
    useWorkspace();
  const [rows, setRows] = useState(() => dotenvRows(rootEnvText));

  const [lastSeed, setLastSeed] = useState(rootEnvText);
  if (lastSeed !== rootEnvText) {
    setLastSeed(rootEnvText);
    setRows(dotenvRows(rootEnvText));
  }

  const serialized = serializeDotenv(rows);
  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveRef.current = () => {
      void saveRootEnv(serialized);
    };
  }, [serialized, saveRootEnv]);

  const isDirty = serialized !== serializeDotenv(dotenvRows(rootEnvText));
  const isPaneFocused = useIsPaneFocused();
  useEffect(() => {
    if (!isPaneFocused) {
      return;
    }
    registerActiveEditor({
      scope: { kind: "env" },
      isDirty,
      canSave: isRootEnvReadable,
      save: () => saveRef.current(),
    });
    return () => registerActiveEditor(null);
  }, [isDirty, isPaneFocused, isRootEnvReadable, registerActiveEditor]);

  return (
    <>
      <KeyValueGrid rows={rows} keyLabel="key" onChange={setRows} />
      {!isRootEnvReadable && (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">
          The workspace folder could not be read, so saving is off to keep the
          existing .env.
        </p>
      )}
    </>
  );
}

import { cn } from "@pziel/pureui";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Variable } from "@/lib/workspace/model";

const BLANK: Variable = { name: "", value: "" };

const dropBlankNames = (rows: Variable[]) =>
  rows.filter((row) => row.name.trim() !== "");

export function KeyValueGrid({
  initialRows,
  keyLabel,
  onChange,
}: {
  initialRows: Variable[];
  keyLabel: "name" | "key";
  onChange: (rows: Variable[]) => void;
}) {
  // `draft` is the editing source of truth; it's seeded once from the initial rows. No reseed on
  // their identity change: callers key this grid on the node id, so a node switch remounts it fresh,
  // and per-keystroke persist (which drops blank-name rows) would otherwise churn the rows' identity
  // and wipe an in-progress blank row (e.g. typing a value before a name).
  const [draft, setDraft] = useState<Variable[]>(initialRows);

  // Mirror `draft` so an edit handler reads the latest rows without a stale closure (synced in an
  // effect, never during render, per react-hooks/refs).
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  });

  const apply = (next: Variable[]) => {
    draftRef.current = next;
    setDraft(next);
    onChange(dropBlankNames(next));
  };

  // Editing the trailing blank row (index === draft.length) materializes it so a new blank appears.
  const editCell = (index: number, patch: Partial<Variable>) =>
    apply(
      index < draftRef.current.length
        ? draftRef.current.map((row, i) =>
            i === index ? { ...row, ...patch } : row,
          )
        : [...draftRef.current, { ...BLANK, ...patch }],
    );

  const display = [...draft, BLANK];
  const cell = "border-r border-b border-border bg-background";
  const input =
    "h-9 w-full bg-background px-2 font-mono text-xs outline-none placeholder:text-muted-foreground";

  return (
    <div
      role="grid"
      className="grid border-t border-l border-border"
      style={{ gridTemplateColumns: "1fr 1fr 2.25rem" }}
    >
      {display.map((row, index) => {
        const isBlankRow = index === draft.length;
        return (
          <div key={index} className="contents">
            <div className={cell}>
              <input
                aria-label={`${keyLabel} ${index + 1}`}
                value={row.name}
                placeholder={isBlankRow ? keyLabel : undefined}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) =>
                  editCell(index, { name: event.target.value })
                }
                className={input}
              />
            </div>
            <div className={cell}>
              <input
                aria-label={`value ${index + 1}`}
                value={row.value}
                placeholder={isBlankRow ? "value" : undefined}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) =>
                  editCell(index, { value: event.target.value })
                }
                className={input}
              />
            </div>
            <div className={cn(cell, "flex items-center justify-center")}>
              {!isBlankRow && (
                <button
                  type="button"
                  aria-label={`Remove ${row.name || "row"}`}
                  onClick={() =>
                    apply(draftRef.current.filter((_, i) => i !== index))
                  }
                  className="flex items-center text-muted-foreground hover:text-foreground"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

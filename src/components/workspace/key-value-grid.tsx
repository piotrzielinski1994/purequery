import { cn } from "@pziel/pureui";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  HighlightedInput,
  type TokenHighlightContext,
} from "@/components/workspace/highlighted-input";
import type { Variable } from "@/lib/workspace/model";

const BLANK: Variable = { name: "", value: "" };

const dropBlankNames = (rows: Variable[]) =>
  rows.filter((row) => row.name.trim() !== "");

const isSameRows = (left: Variable[], right: Variable[]) =>
  left.length === right.length &&
  left.every(
    (row, index) =>
      row.name === right[index].name && row.value === right[index].value,
  );

export function KeyValueGrid({
  rows,
  keyLabel,
  onChange,
  highlight,
}: {
  rows: Variable[];
  keyLabel: "name" | "key";
  onChange: (rows: Variable[]) => void;
  highlight?: TokenHighlightContext;
}) {
  const [draft, setDraft] = useState<Variable[]>(rows);

  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  });

  // Reseed when the upstream rows change identity (node switch / external save). The echo of
  // this grid's own commit (blank-name rows dropped) is skipped, so a value typed into the blank
  // row before its name survives.
  const [seed, setSeed] = useState(rows);
  if (seed !== rows) {
    setSeed(rows);
    if (!isSameRows(rows, dropBlankNames(draft))) {
      setDraft(rows);
    }
  }

  const apply = (next: Variable[]) => {
    draftRef.current = next;
    setDraft(next);
    onChange(dropBlankNames(next));
  };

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
            <div className={cn(cell, "relative")}>
              <HighlightedInput
                ariaLabel={`value ${index + 1}`}
                value={row.value}
                placeholder={isBlankRow ? "value" : undefined}
                highlight={highlight}
                onChange={(value) => editCell(index, { value })}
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

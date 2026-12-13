import { cn, Input } from "@pziel/pureui";
import { Copy, PencilLine } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { useWorkspace } from "@/components/workspace/workspace-context";
import type { EnvEntry, EnvMap } from "@/lib/workspace/dotenv";
import { envKeyOf } from "@/lib/workspace/env-tokens";

export const TOKEN_PATTERN = /(\{\{\s*process\.env\.[A-Za-z0-9_]+\s*\}\})/g;

const HOVER_OPEN_DELAY_MS = 80;
const HOVER_CLOSE_DELAY_MS = 300;

function TokenValueEditor({
  tokenKey,
  entry,
}: {
  tokenKey: string;
  entry: EnvEntry;
}) {
  const { setTokenValue, revealTokenSource } = useWorkspace();
  const [draft, setDraft] = useState(entry.value);
  const target = { key: tokenKey, folderId: entry.folderId };

  const commit = () => {
    if (draft !== entry.value) {
      setTokenValue(target, draft);
    }
  };

  return (
    <div className="flex items-stretch">
      <Input
        aria-label="Value"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
        onWheel={(event) => {
          const input = event.currentTarget;
          const delta =
            Math.abs(event.deltaY) > Math.abs(event.deltaX)
              ? event.deltaY
              : event.deltaX;
          input.scrollLeft += delta;
        }}
        className="h-9 flex-1 rounded-none border-0 bg-transparent font-mono text-xs shadow-none focus-visible:ring-0"
      />
      <button
        type="button"
        aria-label="Copy value"
        onClick={() => {
          navigator.clipboard?.writeText(entry.value);
          toast("Copied to clipboard");
        }}
        className="flex shrink-0 items-center border-l px-2.5 text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Copy className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label="Go to source"
        onClick={() => revealTokenSource(target)}
        className="flex shrink-0 items-center border-l px-2.5 text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <PencilLine className="size-3.5" />
      </button>
    </div>
  );
}

export function EnvTokenChip({ token, env }: { token: string; env: EnvMap }) {
  const tokenKey = envKeyOf(token);
  const entry = env.get(tokenKey);
  return (
    <HoverCard
      openDelay={HOVER_OPEN_DELAY_MS}
      closeDelay={HOVER_CLOSE_DELAY_MS}
    >
      <HoverCardTrigger asChild>
        <span
          className={cn(
            "pointer-events-auto cursor-default",
            entry
              ? "text-amber-500 dark:text-amber-400"
              : "text-red-500 dark:text-red-400",
          )}
        >
          {token}
        </span>
      </HoverCardTrigger>
      <HoverCardContent align="start" className="w-72 overflow-hidden p-0">
        {entry ? (
          <TokenValueEditor
            key={entry.value}
            tokenKey={tokenKey}
            entry={entry}
          />
        ) : (
          <span className="block p-3 font-mono text-xs text-muted-foreground">
            unresolved
          </span>
        )}
      </HoverCardContent>
    </HoverCard>
  );
}

export function TokenHighlight({ text, env }: { text: string; env: EnvMap }) {
  const parts = text.split(TOKEN_PATTERN);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <EnvTokenChip key={index} token={part} env={env} />
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

import {
  cn,
  TokenSuggestion,
  TokenSuggestionName,
  TokenSuggestionSource,
  TokenSuggestions,
} from "@pziel/pureui";
import { useRef, useState } from "react";
import {
  applyTokenCandidate,
  type TokenCandidate,
  tokenCandidates,
  tokenCompletionAt,
} from "@/components/workspace/token-complete";
import { TOKEN_KIND_COLOR } from "@/components/workspace/token-suggestion-style";
import { TokenHighlight } from "@/components/workspace/var-token";
import type { EnvMap } from "@/lib/workspace/dotenv";

const TOKEN_LISTBOX_ID = "highlighted-input-token-listbox";

export type TokenHighlightContext = { env: EnvMap };

export function HighlightedInput({
  value,
  onChange,
  highlight,
  ariaLabel,
  placeholder,
  paddingClass = "px-2",
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  highlight?: TokenHighlightContext;
  ariaLabel?: string;
  placeholder?: string;
  paddingClass?: string;
  className?: string;
}) {
  const showOverlay = highlight !== undefined && value !== "";
  const completionEnabled = highlight !== undefined;
  const ref = useRef<HTMLInputElement>(null);
  const [caret, setCaret] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isDismissed, setIsDismissed] = useState(false);

  const allCandidates = completionEnabled ? tokenCandidates(highlight.env) : [];
  const completion =
    completionEnabled && !isDismissed
      ? tokenCompletionAt(value, caret, allCandidates)
      : null;
  const isOpen = completion !== null;
  const activeCandidate =
    completion?.candidates[
      Math.min(activeIndex, completion.candidates.length - 1)
    ];

  const syncCaret = (el: HTMLInputElement) => {
    setCaret(el.selectionStart ?? el.value.length);
    setIsDismissed(false);
    setActiveIndex(0);
  };

  const pick = (candidate: TokenCandidate) => {
    if (!completion) {
      return;
    }
    const next = applyTokenCandidate(value, completion, caret, candidate);
    onChange(next.text);
    setIsDismissed(true);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (el) {
        el.focus();
        el.setSelectionRange(next.caret, next.caret);
        setCaret(next.caret);
      }
    });
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || !completion) {
      return;
    }
    const count = completion.candidates.length;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % count);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i - 1 + count) % count);
      return;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      if (activeCandidate) {
        pick(activeCandidate);
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setIsDismissed(true);
    }
  };

  return (
    <div className="relative size-full">
      <input
        ref={ref}
        aria-label={ariaLabel}
        type="text"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        aria-expanded={completionEnabled ? isOpen : undefined}
        aria-autocomplete={completionEnabled ? "list" : undefined}
        aria-controls={isOpen ? TOKEN_LISTBOX_ID : undefined}
        onChange={(event) => {
          onChange(event.target.value);
          syncCaret(event.target);
        }}
        onKeyUp={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
        onClick={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
        onBlur={() => setIsDismissed(true)}
        onKeyDown={onInputKeyDown}
        className={cn(
          paddingClass,
          className,
          showOverlay && "text-transparent caret-foreground",
        )}
      />
      {showOverlay && (
        <div
          className={cn(
            "pointer-events-none absolute inset-0 flex items-center truncate font-mono text-xs whitespace-pre",
            paddingClass,
          )}
        >
          <TokenHighlight text={value} env={highlight.env} />
        </div>
      )}
      {isOpen && completion && (
        <TokenSuggestions
          id={TOKEN_LISTBOX_ID}
          activeIndex={activeIndex}
          onActivate={setActiveIndex}
        >
          {completion.candidates.map((candidate, index) => (
            <TokenSuggestion
              key={candidate.name}
              index={index}
              onPick={() => pick(candidate)}
            >
              <TokenSuggestionName className={TOKEN_KIND_COLOR[candidate.kind]}>
                {candidate.name}
              </TokenSuggestionName>
              <TokenSuggestionSource>{candidate.source}</TokenSuggestionSource>
            </TokenSuggestion>
          ))}
        </TokenSuggestions>
      )}
    </div>
  );
}

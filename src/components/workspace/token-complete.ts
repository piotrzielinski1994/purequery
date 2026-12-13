import type { EnvMap } from "@/lib/workspace/dotenv";

export type TokenCandidateKind = "variable" | "dotenv";

export type TokenCandidate = {
  name: string;
  kind: TokenCandidateKind;
  source: string;
};

export type TokenCompletion = {
  prefix: string;
  start: number;
  candidates: TokenCandidate[];
};

const PROCESS_ENV_PREFIX = "process.env.";

export function tokenCandidates(env: EnvMap): TokenCandidate[] {
  const all: TokenCandidate[] = [...env.entries()].map(([key, entry]) => ({
    name: `${PROCESS_ENV_PREFIX}${key}`,
    kind: "dotenv",
    source: entry.source,
  }));
  const order = [...new Set(all.map((c) => c.source))];
  const nearestRank = (source: string): number =>
    order.length - 1 - order.indexOf(source);
  return all.sort((a, b) => {
    const bySource = nearestRank(a.source) - nearestRank(b.source);
    return bySource !== 0 ? bySource : a.name.localeCompare(b.name);
  });
}

function openTokenAt(
  text: string,
  caret: number,
): { prefix: string; start: number } | null {
  for (let i = caret - 1; i >= 1; i -= 1) {
    if (text[i] === "}" && text[i - 1] === "}") {
      return null;
    }
    if (text[i] === "{" && text[i - 1] === "{") {
      const start = i + 1;
      const prefix = text.slice(start, caret);
      if (prefix.includes("}") || prefix.includes("{")) {
        return null;
      }
      return { prefix, start };
    }
  }
  return null;
}

export function tokenCompletionAt(
  text: string,
  caret: number,
  all: TokenCandidate[],
): TokenCompletion | null {
  const open = openTokenAt(text, caret);
  if (open === null) {
    return null;
  }
  const query = open.prefix.trim().toLowerCase();
  const candidates = all.filter((c) => c.name.toLowerCase().includes(query));
  if (candidates.length === 0) {
    return null;
  }
  return { prefix: open.prefix, start: open.start, candidates };
}

export function applyTokenCandidate(
  text: string,
  completion: TokenCompletion,
  caret: number,
  candidate: TokenCandidate,
): { text: string; caret: number } {
  const before = text.slice(0, completion.start);
  const after = text.slice(caret);
  const hasClose = after.startsWith("}}");
  const insert = hasClose ? candidate.name : `${candidate.name}}}`;
  return {
    text: `${before}${insert}${after}`,
    caret: before.length + insert.length + (hasClose ? 2 : 0),
  };
}

import type { TokenCandidateKind } from "@/components/workspace/token-complete";

export const TOKEN_KIND_COLOR: Record<TokenCandidateKind, string> = {
  variable: "text-emerald-500 dark:text-emerald-400",
  dotenv: "text-amber-500 dark:text-amber-400",
};

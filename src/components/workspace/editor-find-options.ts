import type { EditorFindOptions } from "@pziel/pureui";
import { log } from "@/lib/logging/log";

export const EDITOR_FIND_OPTIONS: EditorFindOptions = {
  onOpen: () => log.info("sql: find open"),
};

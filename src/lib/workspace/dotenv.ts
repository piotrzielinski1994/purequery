import type { FolderNode, TreeNode, Variable } from "@/lib/workspace/model";

export type EnvEntry = {
  value: string;
  source: string;
  folderId: string | null;
};

export type EnvMap = ReadonlyMap<string, EnvEntry>;

export type EnvTarget = { key: string; folderId: string | null };

const ROOT_SOURCE = ".env";

const QUOTED = /^(["'])([\s\S]*)\1$/;

export function parseDotenv(text: string): Map<string, string> {
  return new Map(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"))
      .filter((line) => line.includes("="))
      .map((line): [string, string] => {
        const value = line.slice(line.indexOf("=") + 1).trim();
        return [
          line.slice(0, line.indexOf("=")).trim(),
          value.match(QUOTED)?.[2] ?? value,
        ];
      })
      .filter(([key]) => key.length > 0),
  );
}

export function dotenvRows(text: string): Variable[] {
  return [...parseDotenv(text)].map(([name, value]) => ({ name, value }));
}

function dotenvLine(name: string, value: string): string {
  const isAmbiguous = value !== value.trim() || QUOTED.test(value);
  return `${name}=${isAmbiguous ? `"${value}"` : value}`;
}

export function serializeDotenv(rows: Variable[]): string {
  return rows
    .filter((row) => row.name.trim().length > 0)
    .map((row) => dotenvLine(row.name.trim(), row.value))
    .join("\n");
}

export function setDotenvValue(
  text: string,
  key: string,
  value: string,
): string {
  const lines = text === "" ? [] : text.split("\n");
  const isKeyLine = (line: string) => {
    const trimmed = line.trim();
    return (
      !trimmed.startsWith("#") &&
      trimmed.includes("=") &&
      trimmed.slice(0, trimmed.indexOf("=")).trim() === key
    );
  };
  return lines.some(isKeyLine)
    ? lines
        .map((line) => (isKeyLine(line) ? dotenvLine(key, value) : line))
        .join("\n")
    : [...lines, dotenvLine(key, value)].join("\n");
}

export function envValues(
  tree: readonly TreeNode[],
  rootText: string,
): string[] {
  const folderTexts = (nodes: readonly TreeNode[]): string[] =>
    nodes.flatMap((node) =>
      node.kind === "folder"
        ? [node.dotenv ?? "", ...folderTexts(node.children)]
        : [],
    );
  return [rootText, ...folderTexts(tree)].flatMap((text) => [
    ...parseDotenv(text).values(),
  ]);
}

function foldersAbove(
  nodes: readonly TreeNode[],
  id: string,
): FolderNode[] | null {
  if (nodes.some((node) => node.id === id)) {
    return [];
  }
  return nodes.reduce<FolderNode[] | null>((found, node) => {
    if (found !== null || node.kind !== "folder") {
      return found;
    }
    const inner = foldersAbove(node.children, id);
    return inner === null ? null : [node, ...inner];
  }, null);
}

export function effectiveEnv(
  tree: TreeNode[],
  rootText: string,
  nodeId: string,
): EnvMap {
  const above = foldersAbove(tree, nodeId) ?? [];
  const parent = above.at(-1)?.children ?? tree;
  const self = parent.find(
    (node): node is FolderNode => node.id === nodeId && node.kind === "folder",
  );
  const layers = [
    { text: rootText, source: ROOT_SOURCE, folderId: null },
    ...[...above, ...(self ? [self] : [])].map((folder) => ({
      text: folder.dotenv ?? "",
      source: `${folder.name}/.env`,
      folderId: folder.id,
    })),
  ];
  return new Map(
    layers.flatMap(({ text, source, folderId }) =>
      [...parseDotenv(text)].map(([key, value]): [string, EnvEntry] => [
        key,
        { value, source, folderId },
      ]),
    ),
  );
}

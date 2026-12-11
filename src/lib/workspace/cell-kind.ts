// Classifies a column's data type label into a coarse value kind that drives cell colouring in the
// shared DataGrid + RecordView. Labels come from every engine: Postgres udt_name (`int4`,
// `timestamptz`), MySQL/SQLite/Any (`BIGINT`, `TEXT`), MSSQL tiberius column types (`Intn`,
// `NVarchar`, `Bitn`), Mongo BSON labels (`long`, `bool`), and the SQL-result labels the backend
// derives from JSON values (`number`, `boolean`, `text`). Unknown/empty -> "other" (no colour).
export type CellKind = "text" | "number" | "boolean" | "temporal" | "other";

export function cellKindOf(dataType: string | null | undefined): CellKind {
  if (!dataType) {
    return "other";
  }
  const label = dataType.trim().toLowerCase();
  // Postgres arrays (`_int4`, `integer[]`) are not scalar values.
  if (label.startsWith("_") || label.endsWith("[]")) {
    return "other";
  }
  const base = label.replace(/\(.*$/, "").trim();
  if (/^(bool|boolean|bit|bitn)$/.test(base)) {
    return "boolean";
  }
  if (/timestamp|datetime|date|time|interval|^year$/.test(base)) {
    return "temporal";
  }
  if (
    /^(tiny|small|medium|big)?int|^integer|serial|numeric|decimal|^real$|float|double|money|^number$|^long$/.test(
      base,
    )
  ) {
    return "number";
  }
  if (/char|text|string|clob|^name$/.test(base)) {
    return "text";
  }
  return "other";
}

// Concrete Tailwind scales (not theme tokens): the neutral theme's --primary is near-white, so a
// token accent would be invisible - same reasoning as the Logs tab colouring (design.md).
export const CELL_KIND_CLASS: Record<CellKind, string> = {
  text: "text-green-600 dark:text-green-400",
  number: "text-blue-600 dark:text-blue-400",
  boolean: "text-orange-600 dark:text-orange-400",
  temporal: "text-purple-600 dark:text-purple-400",
  other: "",
};

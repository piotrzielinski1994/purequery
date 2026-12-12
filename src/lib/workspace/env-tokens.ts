import type { EnvMap } from "@/lib/workspace/dotenv";
import type { ConnectionConfig } from "@/lib/workspace/model";

export const ENV_TOKEN = /\{\{\s*process\.env\.([A-Za-z0-9_]+)\s*\}\}/g;

const TOKEN_FIELDS: readonly string[] = [
  "host",
  "port",
  "database",
  "user",
  "password",
  "uri",
  "file",
  "region",
  "accessKeyId",
  "secretAccessKey",
  "sessionToken",
  "endpoint",
];

const PORT_DIGITS = /^\d+$/;

const MAX_PORT = 65535;

export type ConnectionResolution =
  | { ok: true; config: ConnectionConfig }
  | { ok: false; kind: "missing-env"; missing: string[] }
  | { ok: false; kind: "invalid-port" };

export function envKeyOf(token: string): string {
  return [...token.matchAll(ENV_TOKEN)][0]?.[1] ?? "";
}

function tokenTexts(config: ConnectionConfig): string[] {
  const fields: Record<string, unknown> = config;
  return TOKEN_FIELDS.map((field) => fields[field]).filter(
    (value): value is string => typeof value === "string",
  );
}

export function resolveConnection(
  config: ConnectionConfig,
  env: EnvMap,
): ConnectionResolution {
  const missing = [
    ...new Set(
      tokenTexts(config).flatMap((text) =>
        [...text.matchAll(ENV_TOKEN)]
          .map((match) => match[1])
          .filter((key) => !env.has(key)),
      ),
    ),
  ];
  if (missing.length > 0) {
    return { ok: false, kind: "missing-env", missing };
  }
  const resolved = Object.fromEntries(
    Object.entries(config).map(([field, value]) => [
      field,
      typeof value === "string" && TOKEN_FIELDS.includes(field)
        ? value.replace(
            ENV_TOKEN,
            (_token, key: string) => env.get(key)?.value ?? "",
          )
        : value,
    ]),
  ) as ConnectionConfig;
  if (!("port" in resolved) || typeof resolved.port === "number") {
    return { ok: true, config: resolved };
  }
  const port = Number(resolved.port);
  if (!PORT_DIGITS.test(resolved.port) || port < 1 || port > MAX_PORT) {
    return { ok: false, kind: "invalid-port" };
  }
  return { ok: true, config: { ...resolved, port } };
}

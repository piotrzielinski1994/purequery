import { describe, expect, it } from "vitest";
import { deserialize, MANIFEST } from "@/lib/workspace/disk-format";
import { effectiveEnv } from "@/lib/workspace/dotenv";
import { resolveConnection } from "@/lib/workspace/env-tokens";
import type { ConnectionConfig } from "@/lib/workspace/model";

// The effective env of a root-level database is the root .env alone (AC-002), so a one-database
// workspace turns a root .env text into the env a connection resolves against.
function envOf(rootText: string) {
  const result = deserialize({
    [MANIFEST]: JSON.stringify({ schemaVersion: 1, name: "W" }),
    "x.db.json": JSON.stringify({
      id: "db-x",
      name: "x",
      order: 0,
      engine: "postgres",
      host: "h",
      port: 5432,
      database: "d",
      user: "u",
      password: "p",
    }),
  });
  if (!result.ok) {
    throw new Error(result.error);
  }
  return effectiveEnv(result.tree, rootText, "db-x");
}

const ENV = envOf(
  [
    "HOST=h.example",
    "PORT=5433",
    "DB=orders",
    "ENV=prod",
    "A=a",
    "B=b",
    "DIR=/data",
    "REGION=eu-west-1",
    "KEY_ID=AKIA1",
    "SECRET=s3",
    "TOKEN=t0",
    "ENDPOINT=http://localhost:8000",
  ].join("\n"),
);

const asConfig = (value: Record<string, unknown>) =>
  value as unknown as ConnectionConfig;

const networkInput = (engine: string) =>
  asConfig({
    engine,
    host: "{{process.env.HOST}}",
    port: "{{process.env.PORT}}",
    database: "{{process.env.DB}}",
    user: "app_{{ process.env.ENV }}",
    password: "{{process.env.A}}-{{process.env.B}}",
  });

const networkResolved = (engine: string) =>
  asConfig({
    engine,
    host: "h.example",
    port: 5433,
    database: "orders",
    user: "app_prod",
    password: "a-b",
  });

describe("resolveConnection fields (AC-003)", () => {
  // AC-003, TC-006 (pure part) - behavior
  it.each([
    ["postgres", networkInput("postgres"), networkResolved("postgres")],
    ["mysql", networkInput("mysql"), networkResolved("mysql")],
    ["sqlserver", networkInput("sqlserver"), networkResolved("sqlserver")],
    [
      "sqlite",
      asConfig({ engine: "sqlite", file: "{{process.env.DIR}}/app.sqlite" }),
      asConfig({ engine: "sqlite", file: "/data/app.sqlite" }),
    ],
    [
      "mongodb",
      asConfig({
        engine: "mongodb",
        host: "{{process.env.HOST}}",
        port: "{{process.env.PORT}}",
        database: "{{process.env.DB}}",
        user: "{{process.env.ENV}}",
        password: "{{process.env.A}}",
        uri: "mongodb://{{process.env.ENV}}:{{process.env.A}}@{{process.env.HOST}}/{{process.env.DB}}",
      }),
      asConfig({
        engine: "mongodb",
        host: "h.example",
        port: 5433,
        database: "orders",
        user: "prod",
        password: "a",
        uri: "mongodb://prod:a@h.example/orders",
      }),
    ],
    [
      "dynamodb",
      asConfig({
        engine: "dynamodb",
        region: "{{process.env.REGION}}",
        accessKeyId: "{{process.env.KEY_ID}}",
        secretAccessKey: "{{process.env.SECRET}}",
        sessionToken: "{{process.env.TOKEN}}",
        endpoint: "{{process.env.ENDPOINT}}",
      }),
      asConfig({
        engine: "dynamodb",
        region: "eu-west-1",
        accessKeyId: "AKIA1",
        secretAccessKey: "s3",
        sessionToken: "t0",
        endpoint: "http://localhost:8000",
      }),
    ],
  ])(
    "should replace every env token in each connection field if the %s config holds tokens",
    (_engine, input, expected) => {
      expect(resolveConnection(input, ENV)).toEqual({
        ok: true,
        config: expected,
      });
    },
  );

  // AC-002, AC-004, TC-004 - behavior
  it("should resolve a token to the empty string and not block if the .env defines the key as KEY=", () => {
    const result = resolveConnection(
      asConfig({
        engine: "postgres",
        host: "localhost",
        port: 5432,
        database: "app",
        user: "app",
        password: "{{process.env.K}}",
      }),
      envOf("K="),
    );

    expect(result).toMatchObject({ ok: true, config: { password: "" } });
  });
});

describe("resolveConnection missing keys (AC-004)", () => {
  // AC-004, TC-009 (pure part) - behavior
  it("should list the distinct undefined keys in field order if tokens name keys no .env defines", () => {
    const result = resolveConnection(
      asConfig({
        engine: "postgres",
        host: "{{process.env.NOPE2}}",
        port: 5432,
        database: "app",
        user: "{{process.env.NOPE2}}",
        password: "{{process.env.NOPE}}",
      }),
      envOf("OTHER=1"),
    );

    expect(result).toMatchObject({
      ok: false,
      kind: "missing-env",
      missing: ["NOPE2", "NOPE"],
    });
  });
});

describe("resolveConnection port (AC-005)", () => {
  const portConfig = asConfig({
    engine: "postgres",
    host: "localhost",
    port: "{{process.env.PORT}}",
    database: "app",
    user: "app",
    password: "pw",
  });

  // AC-005, TC-011 (boundary) - behavior
  it.each([
    ["5433", 5433],
    ["65535", 65535],
  ])(
    "should send the port as the number %s if the token resolves inside 1..65535",
    (value, port) => {
      expect(
        resolveConnection(portConfig, envOf(`PORT=${value}`)),
      ).toMatchObject({ ok: true, config: { port } });
    },
  );

  // AC-005, TC-011 (boundary) - behavior
  it.each(["0", "65536", "54x", ""])(
    "should block with invalid-port if the port token resolves to %j",
    (value) => {
      expect(
        resolveConnection(portConfig, envOf(`PORT=${value}`)),
      ).toMatchObject({ ok: false, kind: "invalid-port" });
    },
  );
});

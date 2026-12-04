import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";

const eslint = new ESLint();

async function violations(code: string, filePath: string, ruleId: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((message) => message.ruleId === ruleId);
}

describe("server clock syntax", () => {
  it.each(["export const t = Date.now();\n", "export const d = new Date();\n"])(
    "flags %j under src/server",
    async (code) => {
      expect(
        await violations(code, "src/server/services/bad.ts", "no-restricted-syntax"),
      ).toHaveLength(1);
    },
  );

  it("allows the same text in the clock module", async () => {
    const code = "export const t = Date.now();\nexport const d = new Date();\n";
    expect(
      await violations(code, "src/server/clock.ts", "no-restricted-syntax"),
    ).toEqual([]);
  });

  it("allows new Date(ms) under src/server", async () => {
    expect(
      await violations(
        "export const d = new Date(0);\n",
        "src/server/services/ok.ts",
        "no-restricted-syntax",
      ),
    ).toEqual([]);
  });
});

describe("app/no-sql-now", () => {
  it("flags now() inside a query string", async () => {
    expect(
      await violations(
        'db.query("select now()");\n',
        "src/server/services/bad.ts",
        "app/no-sql-now",
      ),
    ).toHaveLength(1);
  });

  it("flags pg_catalog.now() in a template chunk", async () => {
    expect(
      await violations(
        "db.query(`select pg_catalog.now()`);\n",
        "src/server/services/bad.ts",
        "app/no-sql-now",
      ),
    ).toHaveLength(1);
  });

  it("allows a bound clock value and a column_default expectation", async () => {
    expect(
      await violations(
        'db.query("select $1", [clock.now()]);\n',
        "src/server/services/ok.ts",
        "app/no-sql-now",
      ),
    ).toEqual([]);
    expect(
      await violations(
        'export const row = { column_default: "now()" };\n',
        "src/test/schema.test.ts",
        "app/no-sql-now",
      ),
    ).toEqual([]);
  });
});

describe("app/no-browser-table-write", () => {
  it.each(["insert", "update", "delete", "upsert"] as const)(
    "flags .from().%s",
    async (method) => {
      expect(
        await violations(
          `client.from("birds").${method}({});\n`,
          "src/components/bad.tsx",
          "app/no-browser-table-write",
        ),
      ).toHaveLength(1);
    },
  );

  it("flags .rpc()", async () => {
    expect(
      await violations(
        'client.rpc("x");\n',
        "src/components/bad.tsx",
        "app/no-browser-table-write",
      ),
    ).toHaveLength(1);
  });

  it("allows Array.from, Map.delete, and the events subscription", async () => {
    const quiet = [
      "export const rows = Array.from([1]);\n",
      "export function drop(map: Map<string, number>, id: string) { map.delete(id); }\n",
      `export function listen(channel: { on: (...args: unknown[]) => void }) {
        channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "events" }, () => undefined);
      }
`,
    ];
    for (const code of quiet) {
      expect(
        await violations(code, "src/components/ok.tsx", "app/no-browser-table-write"),
      ).toEqual([]);
    }
  });
});

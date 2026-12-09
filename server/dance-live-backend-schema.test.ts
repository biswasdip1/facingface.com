import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
const mocked = vi.hoisted(() => ({ db: null as any }));
vi.mock("./db", () => ({ getDb: vi.fn(async () => mocked.db) }));
import { ensureDanceLiveSchema } from "./danceLive/schema";

const oldDatabaseUrl = process.env.DATABASE_URL;
const dialect = new PgDialect();
let statements: string[], transactionCount: number;
beforeEach(() => {
  process.env.DATABASE_URL = "postgres://never-connect.invalid/test";
  statements = [];
  transactionCount = 0;
  mocked.db = {
    transaction: async (work: any) => {
      transactionCount++;
      return work({
        execute: async (query: any) => {
          statements.push(dialect.sqlToQuery(query).sql);
          return [];
        },
      });
    },
  };
});
afterEach(() => {
  if (oldDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = oldDatabaseUrl;
});

describe("D&L backend additive-only schema startup without a real database", () => {
  it("creates only separate D&L tables/indexes in a bounded advisory-locked transaction", async () => {
    await ensureDanceLiveSchema();
    expect(transactionCount).toBe(1);
    const ddl = statements.filter((text) =>
      /CREATE (?:TABLE|INDEX|UNIQUE INDEX)/.test(text),
    );
    expect(ddl).toHaveLength(8);
    expect(
      ddl.every((text) => /dance_live_(clips|reports|review_views)/.test(text)),
    ).toBe(true);
    expect(statements.join("\n")).toContain("pg_advisory_xact_lock");
    expect(statements.join("\n")).toContain("lock_timeout");
    expect(statements.join("\n")).toContain("statement_timeout");
    expect(statements.join("\n")).not.toMatch(
      /ALTER TABLE|DROP |TRUNCATE|drizzle.*migrations|UPDATE (?:users|posts)/i,
    );
    expect(statements.join("\n")).toContain("duration <= 31");
    expect(statements.join("\n")).toContain("WHERE resolved_at IS NULL");
    expect(statements.filter((text) => /LIMIT 0/.test(text))).toHaveLength(3);
  });
  it("is idempotent additive DDL and does nothing when no database is configured", async () => {
    await ensureDanceLiveSchema();
    await ensureDanceLiveSchema();
    expect(transactionCount).toBe(2);
    expect(
      statements
        .filter((text) => /CREATE /.test(text))
        .every((text) => /IF NOT EXISTS/.test(text)),
    ).toBe(true);
    delete process.env.DATABASE_URL;
    await ensureDanceLiveSchema();
    expect(transactionCount).toBe(2);
  });
  it("fails startup rather than claiming ready when database is unavailable or D&L definitions conflict", async () => {
    mocked.db = null;
    await expect(ensureDanceLiveSchema()).rejects.toThrow("unavailable");
    mocked.db = {
      transaction: async (work: any) =>
        work({
          execute: async (query: any) => {
            if (dialect.sqlToQuery(query).sql.includes("LIMIT 0"))
              throw new Error("incompatible existing D&L columns");
            return [];
          },
        }),
    };
    await expect(ensureDanceLiveSchema()).rejects.toThrow("incompatible");
  });
});

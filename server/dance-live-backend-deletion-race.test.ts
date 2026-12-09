import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { User } from "../drizzle/schema";

const mocked = vi.hoisted(() => ({ db: null as any, render: vi.fn() }));
vi.mock("./db", () => ({
  getDb: vi.fn(async () => mocked.db),
  getUserById: vi.fn(async (id: number) => mocked.db.user(id)),
  isUserSuspended: vi.fn(async (id: number) => ({
    suspended:
      !!mocked.db.user(id)?.suspendedUntil &&
      mocked.db.user(id).suspendedUntil > new Date(),
  })),
  isUserBlocked: vi.fn(async () => false),
  areFriends: vi.fn(async () => false),
}));
vi.mock("./danceLive/processing", async (original) => ({
  ...(await original<typeof import("./danceLive/processing")>()),
  prepareDanceMedia: mocked.render,
}));
// Only unrelated purge integrations are stubbed: D&L purge, its filesystem
// cleanup, the redaction transaction, and the job coordinator are production code.
vi.mock("./storage", () => ({ purgeAccountMedia: vi.fn(async () => {}) }));
vi.mock("./danceLiveLive", () => ({
  purgeDanceLiveLiveAccount: vi.fn(async () => {}),
}));
vi.mock("./_core/sdk", () => ({
  sdk: { authenticateRequest: vi.fn() },
}));

import { redactSelfAccount } from "./accountDeletion";
import { processAccountMediaPurge } from "./accountMediaPurge";
import { getUserById, isUserSuspended } from "./db";
import { danceLiveRouter, reviewDanceLiveClip } from "./danceLive/router";
import { danceLiveClips } from "./danceLive/schema";
import { users } from "../drizzle/schema";
import { eq } from "drizzle-orm";
import { clipMediaPaths } from "./danceLive/storage";

const fileKey = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const prepareInput = {
  videoBase64: "AAAA",
  mimeType: "video/webm",
  trimStart: 0,
  duration: 1,
  effect: "none",
  musicId: null,
  originalVolume: 1,
  musicVolume: 0,
} as const;
const dialect = new PgDialect();
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
type Context = {
  id: number;
  locks: Set<string>;
  writes: Map<string, Map<number | string, any>>;
};
type Gate = {
  operation: string;
  entered: ReturnType<typeof deferred<number | null>>;
  released: ReturnType<typeof deferred<void>>;
};
const camel = (name: string) =>
  name.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
function matches(row: any, condition?: SQL) {
  if (!condition) return true;
  const query = dialect.sqlToQuery(condition);
  for (const match of query.sql.matchAll(
    /"[^"]+"\."([^"]+)"\s*(=|<|>)\s*\$(\d+)/g,
  )) {
    const key = camel(match[1]);
    const rawParameter = query.params[Number(match[3]) - 1] as any;
    const parameter =
      row[key] instanceof Date ? new Date(rawParameter) : rawParameter;
    if (match[2] === "=" && row[key] !== parameter) return false;
    if (match[2] === "<" && !(row[key] < parameter)) return false;
    if (match[2] === ">" && !(row[key] > parameter)) return false;
  }
  for (const match of query.sql.matchAll(
    /"[^"]+"\."([^"]+)" in \(([^)]+)\)/g,
  )) {
    const values = [...match[2].matchAll(/\$(\d+)/g)].map(
      (parameter) => query.params[Number(parameter[1]) - 1],
    );
    if (!values.includes(row[camel(match[1])])) return false;
  }
  if (query.sql.includes('"resolved_at" is null') && row.resolvedAt)
    return false;
  return true;
}

/** Read-committed, per-row-lock fixture. Transactions overlap; writes are staged
 * independently and become visible only at commit. Rollback never resets another
 * transaction's state. No real database, network, or transaction-wide mutex. */
class ConcurrentDatabase {
  data = new Map<string, Map<number | string, any>>();
  rowLocks = new Map<
    string,
    { owner: number | null; waiters: Array<() => void> }
  >();
  events: string[] = [];
  gates: Gate[] = [];
  nextId = 100;
  nextTransaction = 1;
  active = 0;
  maxActive = 0;
  failDraftCommit = false;
  failApprovalUpdate = false;

  constructor() {
    for (const table of [
      "users",
      "posts",
      "dance_live_clips",
      "dance_live_reports",
      "dance_live_review_views",
      "account_media_purge_jobs",
      "deleted_account_identities",
    ])
      this.data.set(table, new Map());
    for (const id of [1, 2, 3])
      this.seed("users", {
        id,
        openId: `member:${id}`,
        name: `Member ${id}`,
        avatar: null,
        role: id === 3 ? "admin" : "user",
        deletedAt: null,
        suspendedUntil: null,
      });
  }
  seed(table: string, row: any, key: number | string = row.id) {
    this.data.get(table)!.set(key, structuredClone(row));
  }
  user(id: number): User | undefined {
    return structuredClone(this.data.get("users")!.get(id));
  }
  rows(table: string, tx?: Context) {
    const rows = new Map(this.data.get(table));
    for (const [key, value] of tx?.writes.get(table) ?? []) {
      if (value === null) rows.delete(key);
      else rows.set(key, value);
    }
    return [...rows.values()].map((row) => structuredClone(row));
  }
  holdNext(operation: string) {
    const gate: Gate = { operation, entered: deferred(), released: deferred() };
    this.gates.push(gate);
    return {
      entered: gate.entered.promise,
      resume: () => gate.released.resolve(),
    };
  }
  observeNext(operation: string) {
    const gate = this.holdNext(operation);
    gate.resume();
    return gate.entered;
  }
  async event(operation: string, tx?: Context) {
    this.events.push(`${tx?.id ?? "db"}:${operation}`);
    const index = this.gates.findIndex((gate) => gate.operation === operation);
    if (index >= 0) {
      const [gate] = this.gates.splice(index, 1);
      gate.entered.resolve(tx?.id ?? null);
      await gate.released.promise;
    }
  }
  async lock(tx: Context, table: string, id: number | string) {
    const key = `${table}:${id}`;
    if (tx.locks.has(key)) return;
    let lock = this.rowLocks.get(key);
    if (!lock) {
      lock = { owner: null, waiters: [] };
      this.rowLocks.set(key, lock);
    }
    if (lock.owner !== null) await this.event(`wait:${key}`, tx);
    while (lock.owner !== null) {
      await new Promise<void>((resolve) => lock!.waiters.push(resolve));
    }
    lock.owner = tx.id;
    tx.locks.add(key);
    await this.event(`lock:${key}`, tx);
  }
  stage(tx: Context, table: string, id: number | string, row: any) {
    if (!tx.writes.has(table)) tx.writes.set(table, new Map());
    tx.writes.get(table)!.set(id, structuredClone(row));
  }
  client(tx?: Context): any {
    const self = this;
    return {
      select: () => ({
        from(table: any) {
          const name = getTableName(table);
          let condition: SQL | undefined,
            limit = Infinity,
            locked = false;
          const chain: any = {
            where(value: SQL) {
              condition = value;
              return chain;
            },
            limit(value: number) {
              limit = value;
              return chain;
            },
            orderBy() {
              return chain;
            },
            for(kind: string) {
              expect(kind).toBe("update");
              expect(tx).toBeDefined();
              locked = true;
              return chain;
            },
            then(resolve: any, reject: any) {
              return (async () => {
                const initial = self
                  .rows(name, tx)
                  .filter((row) => matches(row, condition))
                  .slice(0, limit);
                if (locked)
                  for (const row of initial) await self.lock(tx!, name, row.id);
                for (const row of initial)
                  await self.event(`read:${name}:${row.id}`, tx);
                // Re-read after waiting for FOR UPDATE (including tombstones).
                return self
                  .rows(name, tx)
                  .filter((row) => matches(row, condition))
                  .slice(0, limit);
              })().then(resolve, reject);
            },
          };
          return chain;
        },
      }),
      insert: (table: any) => ({
        values(value: any) {
          const name = getTableName(table);
          let conflict = false;
          const save = async () => {
            if (!tx)
              throw new Error("Fixture forbids nontransactional inserts");
            await self.event(`insert:${name}`, tx);
            if (
              conflict &&
              name === "dance_live_reports" &&
              self
                .rows(name, tx)
                .some(
                  (row) =>
                    row.clipId === value.clipId &&
                    row.reporterId === value.reporterId &&
                    !row.resolvedAt,
                )
            )
              return [];
            const row = {
              id: self.nextId++,
              caption: "",
              feedPostId: null,
              reviewReason: null,
              reviewedBy: null,
              submittedAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              resolvedAt: null,
              ...value,
            };
            await self.lock(tx, name, row.id);
            self.stage(tx, name, row.id, row);
            return [structuredClone(row)];
          };
          const chain: any = {
            returning: () => save(),
            onConflictDoNothing() {
              conflict = true;
              return chain;
            },
            then: (resolve: any, reject: any) => save().then(resolve, reject),
          };
          return chain;
        },
      }),
      update: (table: any) => ({
        set(value: any) {
          const name = getTableName(table);
          let condition: SQL | undefined;
          const save = async () => {
            if (!tx)
              throw new Error("Fixture forbids nontransactional ORM updates");
            await self.event(`update:${name}`, tx);
            if (
              name === "dance_live_clips" &&
              value.status === "approved" &&
              self.failApprovalUpdate
            )
              throw new Error("Injected approval update failure");
            const selected = self
              .rows(name, tx)
              .filter((row) => matches(row, condition));
            for (const row of selected) await self.lock(tx, name, row.id);
            const current = self
              .rows(name, tx)
              .filter((row) => matches(row, condition));
            for (const row of current)
              self.stage(tx, name, row.id, { ...row, ...value });
            return current.map((row) => ({ ...row, ...value }));
          };
          const chain: any = {
            where(value: SQL) {
              condition = value;
              return chain;
            },
            returning: () => save(),
            then: (resolve: any, reject: any) => save().then(resolve, reject),
          };
          return chain;
        },
      }),
      delete: (table: any) => ({
        async where(condition: SQL) {
          if (!tx) throw new Error("Fixture forbids nontransactional deletes");
          const name = getTableName(table);
          await self.event(`delete:${name}`, tx);
          const selected = self
            .rows(name, tx)
            .filter((row) => matches(row, condition));
          for (const row of selected) await self.lock(tx, name, row.id);
          for (const row of self
            .rows(name, tx)
            .filter((row) => matches(row, condition)))
            self.stage(tx, name, row.id, null);
        },
      }),
      execute: (query: SQL) => self.execute(query, tx),
    };
  }
  select = () => this.client().select();
  async transaction<T>(work: (tx: any) => Promise<T>): Promise<T> {
    const tx: Context = {
      id: this.nextTransaction++,
      locks: new Set(),
      writes: new Map(),
    };
    this.active++;
    this.maxActive = Math.max(this.maxActive, this.active);
    await this.event("begin", tx);
    try {
      const result = await work(this.client(tx));
      if (
        this.failDraftCommit &&
        [...(tx.writes.get("dance_live_clips")?.values() ?? [])].some(
          (row) => row?.status === "draft",
        )
      )
        throw new Error("Injected draft commit failure");
      for (const [table, changes] of tx.writes)
        for (const [id, row] of changes) {
          if (row === null) this.data.get(table)!.delete(id);
          else this.data.get(table)!.set(id, structuredClone(row));
        }
      await this.event("commit", tx);
      return result;
    } catch (error) {
      await this.event("rollback", tx);
      throw error;
    } finally {
      for (const key of tx.locks) {
        this.events.push(`${tx.id}:unlock:${key}`);
        const lock = this.rowLocks.get(key)!;
        lock.owner = null;
        lock.waiters.shift()?.();
      }
      this.active--;
    }
  }
  async execute(query: SQL, tx?: Context): Promise<any[]> {
    const compiled = dialect.sqlToQuery(query),
      text = compiled.sql;
    const userId = compiled.params.at(-1) as number;
    if (text.includes('SELECT "id", "openId", "deletedAt" FROM "users"')) {
      expect(tx).toBeDefined();
      expect(text).toContain("FOR UPDATE");
      if (this.user(userId)) await this.lock(tx!, "users", userId);
      return this.rows("users", tx).filter((row) => row.id === userId);
    }
    if (text.includes('SELECT "stripeSubscriptionId"')) return [];
    if (text.includes("information_schema.tables"))
      return [...this.data.keys()].map((tableName) => ({ tableName }));
    if (text.startsWith('UPDATE "posts"')) {
      expect(tx?.locks.has(`users:${userId}`)).toBe(true);
      await this.event("redact:posts", tx);
      for (const post of this.rows("posts", tx).filter(
        (row) => row.authorId === userId,
      )) {
        await this.lock(tx!, "posts", post.id);
        this.stage(tx!, "posts", post.id, {
          ...post,
          text: "[Deleted]",
          mediaUrl: null,
          videoPosterUrl: null,
          isFlagged: true,
          flagReason: "Account deleted",
        });
      }
      return [];
    }
    if (text.startsWith('UPDATE "users"')) {
      expect(tx?.locks.has(`users:${userId}`)).toBe(true);
      this.stage(tx!, "users", userId, {
        ...this.rows("users", tx).find((row) => row.id === userId),
        deletedAt: new Date(),
        openId: `deleted:${userId}`,
        name: "Deleted member",
      });
      await this.event(`redact:users:${userId}`, tx);
      return [];
    }
    if (text.startsWith('INSERT INTO "deleted_account_identities"')) {
      this.stage(
        tx!,
        "deleted_account_identities",
        compiled.params[0] as string,
        { identityHash: compiled.params[0] },
      );
      return [];
    }
    if (text.startsWith('INSERT INTO "account_media_purge_jobs"')) {
      this.stage(tx!, "account_media_purge_jobs", userId, {
        userId,
        completedAt: null,
      });
      return [];
    }
    if (text.includes('SELECT job."userId"')) {
      const job = this.data.get("account_media_purge_jobs")!.get(userId);
      return job && !job.completedAt && this.user(userId)?.deletedAt
        ? [{ userId }]
        : [];
    }
    if (text.startsWith('UPDATE "account_media_purge_jobs"')) {
      const job = this.data.get("account_media_purge_jobs")!.get(userId);
      this.seed(
        "account_media_purge_jobs",
        { ...job, completedAt: new Date() },
        userId,
      );
      await this.event(`purge:completed:${userId}`);
      return [];
    }
    throw new Error(`Unhandled SQL in concurrency fixture: ${text}`);
  }
  assertReleased() {
    expect(this.active).toBe(0);
    expect(
      [...this.rowLocks.values()].every(
        (lock) => lock.owner === null && !lock.waiters.length,
      ),
    ).toBe(true);
    expect(this.gates).toHaveLength(0);
  }
}

let db: ConcurrentDatabase, temp: string;
const oldDance = process.env.DANCE_LIVE_STORAGE_PATH;
const oldMedia = process.env.MEDIA_STORAGE_PATH;
async function writeExport(key = fileKey) {
  const files = clipMediaPaths(key);
  await mkdir(files.directory, { recursive: true });
  await writeFile(files.video, "private rendered video");
  await writeFile(files.thumbnail, "private thumbnail");
}
async function missingExport(key = fileKey) {
  await expect(access(clipMediaPaths(key).directory)).rejects.toMatchObject({
    code: "ENOENT",
  });
}
function caller(id = 1) {
  return danceLiveRouter.createCaller({
    user: db.user(id)!,
    req: {} as any,
    res: {} as any,
  });
}
async function seedClip(
  status: "draft" | "pending" | "approved" = "pending",
  shareToFeed = true,
) {
  db.seed("dance_live_clips", {
    id: 4,
    ownerId: 1,
    fileKey,
    caption: "Happy dance",
    status,
    audience: "public",
    duration: 1,
    musicId: null,
    effect: "none",
    shareToFeed,
    feedPostId: null,
    reviewedBy: null,
    reviewReason: null,
    submittedAt: new Date(Date.now() - 2000),
    createdAt: new Date(Date.now() - 3000),
    updatedAt: new Date(),
  });
  db.seed("dance_live_review_views", {
    id: 8,
    clipId: 4,
    adminId: 3,
    viewedAt: new Date(),
  });
  await writeExport();
}
async function purge(id = 1) {
  expect(await processAccountMediaPurge(id)).toBe(true);
  expect(
    db.data.get("account_media_purge_jobs")!.get(id).completedAt,
  ).toBeInstanceOf(Date);
}
function review() {
  return reviewDanceLiveClip(db.user(3)!, { clipId: 4, approve: true });
}
function settle<T>(work: Promise<T>) {
  return work.then(
    (value) => ({ value, error: undefined }),
    (error) => ({ value: undefined, error }),
  );
}
beforeEach(async () => {
  vi.clearAllMocks();
  db = new ConcurrentDatabase();
  mocked.db = db;
  temp = await mkdtemp(path.join(os.tmpdir(), "dance-deletion-race-"));
  process.env.MEDIA_STORAGE_PATH = path.join(temp, "public");
  process.env.DANCE_LIVE_STORAGE_PATH = path.join(temp, "private");
  mocked.render.mockImplementation(async () => {
    await writeExport();
    await db.event("render:complete");
    return { fileKey, duration: 1, bytes: 22 };
  });
});
afterEach(async () => {
  await rm(temp, { recursive: true, force: true });
  if (oldDance === undefined) delete process.env.DANCE_LIVE_STORAGE_PATH;
  else process.env.DANCE_LIVE_STORAGE_PATH = oldDance;
  if (oldMedia === undefined) delete process.env.MEDIA_STORAGE_PATH;
  else process.env.MEDIA_STORAGE_PATH = oldMedia;
});

describe("D&L owner-lock serialization against real redaction and completed purge", () => {
  it("deletion wins: rendered draft waits on users, rechecks the tombstone after purge completion, and removes untracked exports", async () => {
    const deletionLock = db.holdNext("lock:users:1");
    const deletion = redactSelfAccount(db, 1);
    const deletionId = await deletionLock.entered;
    const draftLock = db.holdNext("lock:users:1");
    const waiting = db.observeNext("wait:users:1");
    const draft = settle(caller().prepare(prepareInput));
    const draftId = await waiting;
    expect(draftId).not.toBe(deletionId);
    expect(db.maxActive).toBe(2);
    expect(db.events).not.toContain(`${draftId}:insert:dance_live_clips`);
    await access(clipMediaPaths(fileKey).video);
    deletionLock.resume();
    await deletion;
    await draftLock.entered;
    await purge();
    // The purge job completed without seeing this still-untracked rendered file.
    await access(clipMediaPaths(fileKey).video);
    draftLock.resume();
    expect((await draft).error).toMatchObject({ code: "FORBIDDEN" });
    expect(db.rows("dance_live_clips")).toHaveLength(0);
    expect(db.events).not.toContain(`${draftId}:insert:dance_live_clips`);
    await missingExport();
    db.assertReleased();
  });

  it("draft wins: deletion waits until draft commit, then purge discovers and removes its rows and files", async () => {
    const insert = db.holdNext("insert:dance_live_clips");
    const draft = caller().prepare(prepareInput);
    const draftId = await insert.entered;
    expect(db.events).toContain(`${draftId}:lock:users:1`);
    const waiting = db.observeNext("wait:users:1");
    const deletion = redactSelfAccount(db, 1);
    const deletionId = await waiting;
    expect(db.user(1)!.deletedAt).toBeNull();
    expect(db.rows("account_media_purge_jobs")).toHaveLength(0);
    insert.resume();
    expect((await draft).status).toBe("draft");
    await deletion;
    expect(db.events.indexOf(`${draftId}:commit`)).toBeLessThan(
      db.events.indexOf(`${deletionId}:redact:posts`),
    );
    await purge();
    expect(db.rows("dance_live_clips")).toHaveLength(0);
    await missingExport();
    expect(db.maxActive).toBeGreaterThanOrEqual(2);
    db.assertReleased();
  });

  it("deletion wins approval: the candidate lookup cannot authorize a Feed insert after redaction and completed purge", async () => {
    await seedClip();
    const deletionLock = db.holdNext("lock:users:1");
    const deletion = redactSelfAccount(db, 1);
    await deletionLock.entered;
    const approvalLock = db.holdNext("lock:users:1");
    const waiting = db.observeNext("wait:users:1");
    const approval = settle(review());
    const approvalId = await waiting;
    expect(db.events).not.toContain(`${approvalId}:lock:dance_live_clips:4`);
    deletionLock.resume();
    await deletion;
    await approvalLock.entered;
    await purge();
    approvalLock.resume();
    expect((await approval).error).toMatchObject({ code: "FORBIDDEN" });
    expect(db.rows("posts")).toHaveLength(0);
    expect(db.rows("dance_live_clips")).toHaveLength(0);
    expect(db.rows("dance_live_review_views")).toHaveLength(0);
    expect(db.events).not.toContain(`${approvalId}:insert:posts`);
    // Direct moderation must not use out-of-transaction account helper reads.
    expect(getUserById).not.toHaveBeenCalled();
    expect(isUserSuspended).not.toHaveBeenCalled();
    await missingExport();
    db.assertReleased();
  });

  it("approval wins: users then clip stay locked through Feed insert, so deletion subsequently redacts that post", async () => {
    await seedClip();
    const insert = db.holdNext("insert:posts");
    const approval = review();
    const approvalId = await insert.entered;
    const ownerIndex = db.events.indexOf(`${approvalId}:lock:users:1`);
    const clipIndex = db.events.indexOf(
      `${approvalId}:lock:dance_live_clips:4`,
    );
    expect(ownerIndex).toBeLessThan(clipIndex);
    const waiting = db.observeNext("wait:users:1");
    const deletion = redactSelfAccount(db, 1);
    const deletionId = await waiting;
    expect(db.events).not.toContain(`${deletionId}:redact:posts`);
    insert.resume();
    expect((await approval).status).toBe("approved");
    await deletion;
    expect(db.rows("posts")).toHaveLength(1);
    expect(db.rows("posts")[0]).toMatchObject({
      text: "[Deleted]",
      mediaUrl: null,
      videoPosterUrl: null,
      isFlagged: true,
    });
    expect(db.events.indexOf(`${approvalId}:commit`)).toBeLessThan(
      db.events.indexOf(`${deletionId}:redact:posts`),
    );
    await purge();
    expect(db.rows("dance_live_clips")).toHaveLength(0);
    expect(db.rows("posts")[0].mediaUrl).toBeNull();
    await missingExport();
    db.assertReleased();
  });

  it("two truly overlapping approvals still create one Feed post and preserve clip-row idempotence", async () => {
    await seedClip();
    const insert = db.holdNext("insert:posts");
    const first = review();
    const firstId = await insert.entered;
    const waiting = db.observeNext("wait:users:1");
    const second = review();
    const secondId = await waiting;
    expect(secondId).not.toBe(firstId);
    expect(db.maxActive).toBe(2);
    insert.resume();
    const results = await Promise.all([first, second]);
    expect(results[0].feedPostId).toBe(results[1].feedPostId);
    expect(db.rows("posts")).toHaveLength(1);
    for (const id of [firstId, secondId]) {
      expect(db.events.indexOf(`${id}:lock:users:1`)).toBeLessThan(
        db.events.indexOf(`${id}:lock:dance_live_clips:4`),
      );
    }
    db.assertReleased();
  });

  it("failed draft commit rolls back the inserted row, removes exports, and releases the owner lock", async () => {
    db.failDraftCommit = true;
    await expect(caller().prepare(prepareInput)).rejects.toThrow(
      "Injected draft commit failure",
    );
    expect(
      db.events.some((event) => event.endsWith(":insert:dance_live_clips")),
    ).toBe(true);
    expect(db.rows("dance_live_clips")).toHaveLength(0);
    expect(db.user(1)!.deletedAt).toBeNull();
    await missingExport();
    await redactSelfAccount(db, 1);
    await purge();
    db.assertReleased();
  });

  it("failed approval update rolls back the Feed insert and releases both owner and clip locks", async () => {
    await seedClip();
    db.failApprovalUpdate = true;
    await expect(review()).rejects.toThrow("Injected approval update failure");
    expect(db.events.some((event) => event.endsWith(":insert:posts"))).toBe(
      true,
    );
    expect(db.rows("posts")).toHaveLength(0);
    expect(db.rows("dance_live_clips")[0]).toMatchObject({
      status: "pending",
      feedPostId: null,
    });
    await redactSelfAccount(db, 1);
    await purge();
    await missingExport();
    db.assertReleased();
  });

  it("suspension committed during rendering is checked inside the draft transaction and denied exports are removed", async () => {
    const render = db.holdNext("render:complete");
    const draft = settle(caller().prepare(prepareInput));
    await render.entered;
    await db.transaction(async (tx) => {
      await tx.select().from(users).where(eq(users.id, 1)).for("update");
      await tx
        .update(users)
        .set({ suspendedUntil: new Date(Date.now() + 60_000) })
        .where(eq(users.id, 1));
    });
    render.resume();
    expect((await draft).error).toMatchObject({ code: "FORBIDDEN" });
    expect(db.rows("dance_live_clips")).toHaveLength(0);
    expect(getUserById).toHaveBeenCalledTimes(1);
    expect(isUserSuspended).toHaveBeenCalledTimes(1);
    await missingExport();
    db.assertReleased();
  });

  it("approval rechecks immutable ownership after both locks instead of trusting the candidate lookup", async () => {
    await seedClip();
    const ownerLock = db.holdNext("lock:users:1");
    const approval = settle(review());
    await ownerLock.entered;
    // Simulate an unexpected external ownership change, not a supported route.
    await db.transaction(async (tx) => {
      await tx
        .select()
        .from(danceLiveClips)
        .where(eq(danceLiveClips.id, 4))
        .for("update");
      await tx
        .update(danceLiveClips)
        .set({ ownerId: 2 })
        .where(eq(danceLiveClips.id, 4));
    });
    ownerLock.resume();
    expect((await approval).error).toMatchObject({ code: "NOT_FOUND" });
    expect(db.rows("posts")).toHaveLength(0);
    db.assertReleased();
  });

  it.each(["publish", "discard"] as const)(
    "%s locks the owner before the clip and cannot mutate after deletion wins",
    async (operation) => {
      await seedClip("draft");
      const deletionLock = db.holdNext("lock:users:1");
      const deletion = redactSelfAccount(db, 1);
      await deletionLock.entered;
      const waiting = db.observeNext("wait:users:1");
      const member = caller();
      const mutation = settle<unknown>(
        operation === "publish"
          ? member.publish({
              clipId: 4,
              caption: "Dance",
              audience: "public",
              shareToFeed: true,
            })
          : member.discard({ clipId: 4 }),
      );
      const mutationId = await waiting;
      expect(db.events).not.toContain(`${mutationId}:lock:dance_live_clips:4`);
      deletionLock.resume();
      await deletion;
      expect((await mutation).error).toMatchObject({ code: "FORBIDDEN" });
      await purge();
      expect(db.rows("dance_live_clips")).toHaveLength(0);
      await missingExport();
      db.assertReleased();
    },
  );

  it("reporter deletion wins: report holds sorted user locks, denies the tombstoned actor, and creates no post-purge report", async () => {
    await seedClip("approved");
    const deletionLock = db.holdNext("lock:users:2");
    const deletion = redactSelfAccount(db, 2);
    await deletionLock.entered;
    const reporterLock = db.holdNext("lock:users:2");
    const waiting = db.observeNext("wait:users:2");
    const report = settle(
      caller(2).report({ clipId: 4, reason: "Nudity in video" }),
    );
    const reportId = await waiting;
    expect(db.events).toContain(`${reportId}:lock:users:1`);
    expect(db.events).not.toContain(`${reportId}:lock:dance_live_clips:4`);
    deletionLock.resume();
    await deletion;
    await reporterLock.entered;
    await purge(2);
    reporterLock.resume();
    expect((await report).error).toMatchObject({ code: "FORBIDDEN" });
    expect(db.rows("dance_live_reports")).toHaveLength(0);
    expect(db.events).not.toContain(`${reportId}:insert:dance_live_reports`);
    await access(clipMediaPaths(fileKey).video);
    db.assertReleased();
  });

  it("successful reports acquire ascending distinct user locks before the clip and do not re-read account eligibility outside the transaction", async () => {
    await seedClip("approved");
    await caller(2).report({ clipId: 4, reason: "Nudity in video" });
    const locks = db.events.filter((event) => /^\d+:lock:/.test(event));
    expect(locks.slice(0, 3)).toEqual([
      "1:lock:users:1",
      "1:lock:users:2",
      "1:lock:dance_live_clips:4",
    ]);
    expect(db.rows("dance_live_reports")).toHaveLength(1);
    expect(getUserById).toHaveBeenCalledTimes(1);
    expect(isUserSuspended).toHaveBeenCalledTimes(1);
    db.assertReleased();
  });
});

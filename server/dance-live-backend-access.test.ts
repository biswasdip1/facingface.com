import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "../drizzle/schema";
import { validateDanceLiveText } from "../shared/danceLive";
import {
  activeDanceLiveUser,
  canViewDanceLiveClip,
  isDanceLiveAdmin,
  type DanceLiveAccessDependencies,
} from "./danceLive/access";
import { parseDanceLiveRange } from "./danceLive/media";
import {
  publishInputSchema,
  reviewInputSchema,
  toDanceLiveClipDTO,
} from "./danceLive/router";
import { danceLiveStorageRoot } from "./danceLive/storage";
import type { DanceLiveClipRow } from "./danceLive/schema";

const owner = {
  id: 1,
  name: "Owner",
  avatar: null,
  role: "user",
  deletedAt: null,
  suspendedUntil: null,
} as User;
const viewer = { ...owner, id: 2 };
const clip = {
  id: 4,
  ownerId: 1,
  fileKey: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  caption: "Friends dancing",
  audience: "private",
  status: "draft",
  duration: 1.2,
  musicId: null,
  effect: "mirror",
  shareToFeed: false,
  feedPostId: null,
  reviewReason: null,
  reviewedBy: null,
  submittedAt: null,
  createdAt: new Date("2026-12-09T00:00:00Z"),
  updatedAt: new Date(),
} satisfies DanceLiveClipRow;
let deps: DanceLiveAccessDependencies;
beforeEach(() => {
  deps = {
    getUserById: vi.fn(async () => owner),
    isUserSuspended: vi.fn(async () => ({ suspended: false })),
    isUserBlocked: vi.fn(async () => false),
    areFriends: vi.fn(async () => false),
  };
});

describe("D&L backend family-friendly text and API contract", () => {
  it.each([
    "f u c k",
    "f.u.c.k",
    "f\u200Buck",
    "f@ck",
    "shit",
    "pornography",
    "nudes",
    "sexual content",
    "मुजी",
    "अश्लील",
  ])("rejects prohibited or obfuscated caption %s", (text) => {
    expect(validateDanceLiveText(text).valid).toBe(false);
  });
  it("accepts family-friendly English/Nepali and normalizes safe text", () => {
    expect(
      validateDanceLiveText("  Happy dance with friends!  "),
    ).toMatchObject({ valid: true, text: "Happy dance with friends!" });
    expect(validateDanceLiveText("नाचौँ साथी").valid).toBe(true);
    expect(validateDanceLiveText("x".repeat(501)).valid).toBe(false);
    expect(validateDanceLiveText("hello\u0000world").valid).toBe(false);
  });
  it("defaults optional Feed sharing off and cannot submit profane text or approve by default", () => {
    expect(
      publishInputSchema.parse({
        clipId: 4,
        caption: "Dance",
        audience: "public",
      }).shareToFeed,
    ).toBe(false);
    expect(
      publishInputSchema.safeParse({
        clipId: 4,
        caption: "porn",
        audience: "public",
      }).success,
    ).toBe(false);
    expect(reviewInputSchema.safeParse({ clipId: 4 }).success).toBe(false);
    expect(
      reviewInputSchema.safeParse({ clipId: 4, approve: false }).success,
    ).toBe(false);
    expect(
      reviewInputSchema.parse({
        clipId: 4,
        approve: false,
        reason: "Not family friendly",
      }).approve,
    ).toBe(false);
  });
  it("returns an explicit DTO without raw source/storage key/owner email", () => {
    const dto = toDanceLiveClipDTO(clip, owner);
    expect(dto.clipId).toBe(4);
    expect(dto.videoUrl).toBe("/api/dance-live/media/4/video");
    expect(dto.thumbnailUrl).toBe("/api/dance-live/media/4/thumbnail");
    expect(dto.createdAt).toBe("2026-12-09T00:00:00.000Z");
    expect(dto).not.toHaveProperty("fileKey");
    expect(dto).not.toHaveProperty("sourceUrl");
    expect(Object.keys(dto.author).sort()).toEqual(["avatar", "id", "name"]);
  });
});

describe("D&L backend visibility cannot bypass pending review or privacy", () => {
  it.each(["draft", "pending", "rejected"] as const)(
    "keeps %s owner-only even for accepted friends",
    async (status) => {
      vi.mocked(deps.areFriends).mockResolvedValue(true);
      expect(
        await canViewDanceLiveClip({ ...clip, status }, viewer, false, deps),
      ).toBe(false);
      expect(
        await canViewDanceLiveClip({ ...clip, status }, owner, false, deps),
      ).toBe(true);
    },
  );
  it("requires sign-in for approved public clips", async () => {
    expect(
      await canViewDanceLiveClip(
        { ...clip, status: "approved", audience: "public" },
        null,
        false,
        deps,
      ),
    ).toBe(false);
    expect(
      await canViewDanceLiveClip(
        { ...clip, status: "approved", audience: "public" },
        viewer,
        false,
        deps,
      ),
    ).toBe(true);
  });
  it("requires accepted friendship for approved private clips", async () => {
    expect(
      await canViewDanceLiveClip(
        { ...clip, status: "approved" },
        viewer,
        false,
        deps,
      ),
    ).toBe(false);
    vi.mocked(deps.areFriends).mockResolvedValue(true);
    expect(
      await canViewDanceLiveClip(
        { ...clip, status: "approved" },
        viewer,
        false,
        deps,
      ),
    ).toBe(true);
  });
  it.each([
    [2, 1],
    [1, 2],
  ])("denies either block direction %s→%s", async (from, to) => {
    vi.mocked(deps.isUserBlocked).mockImplementation(
      async (a, b) => a === from && b === to,
    );
    vi.mocked(deps.areFriends).mockResolvedValue(true);
    expect(
      await canViewDanceLiveClip(
        { ...clip, status: "approved", audience: "public" },
        viewer,
        false,
        deps,
      ),
    ).toBe(false);
    expect(
      await canViewDanceLiveClip(
        { ...clip, status: "approved" },
        viewer,
        false,
        deps,
      ),
    ).toBe(false);
  });
  it("denies missing/deleted/suspended owners, including to their owner and admin", async () => {
    for (const inactive of [
      undefined,
      { ...owner, deletedAt: new Date() },
      { ...owner, suspendedUntil: new Date(Date.now() + 60_000) },
    ]) {
      vi.mocked(deps.getUserById).mockResolvedValue(inactive);
      expect(await canViewDanceLiveClip(clip, owner, false, deps)).toBe(false);
      expect(
        await canViewDanceLiveClip(
          clip,
          { ...viewer, role: "admin" },
          true,
          deps,
        ),
      ).toBe(false);
    }
  });
  it("denies inactive viewers and all discarded clips", async () => {
    expect(
      await canViewDanceLiveClip(
        clip,
        { ...owner, deletedAt: new Date() },
        false,
        deps,
      ),
    ).toBe(false);
    expect(
      await canViewDanceLiveClip(
        clip,
        { ...owner, suspendedUntil: new Date(Date.now() + 60_000) },
        false,
        deps,
      ),
    ).toBe(false);
    expect(
      await canViewDanceLiveClip(
        { ...clip, status: "discarded" },
        owner,
        true,
        deps,
      ),
    ).toBe(false);
  });
  it("permits explicit protected admin review but never exposes pending clips via ordinary feed checks", async () => {
    const admin = { ...viewer, role: "admin" } as User;
    expect(await canViewDanceLiveClip(clip, admin, false, deps)).toBe(false);
    expect(await canViewDanceLiveClip(clip, admin, true, deps)).toBe(true);
    expect(await canViewDanceLiveClip(clip, viewer, true, deps)).toBe(false);
    expect(isDanceLiveAdmin({ role: "super_admin" })).toBe(true);
    expect(
      activeDanceLiveUser({ deletedAt: null, suspendedUntil: new Date(0) }),
    ).toBe(true);
  });
});

describe("D&L backend safe range playback and storage separation", () => {
  it("accepts bounded open ended and suffix byte ranges", () => {
    expect(parseDanceLiveRange(undefined, 100)).toBe(null);
    expect(parseDanceLiveRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(parseDanceLiveRange("bytes=10-", 100)).toEqual({
      start: 10,
      end: 99,
    });
    expect(parseDanceLiveRange("bytes=-20", 100)).toEqual({
      start: 80,
      end: 99,
    });
    expect(parseDanceLiveRange("bytes=20-999", 100)).toEqual({
      start: 20,
      end: 99,
    });
  });
  it.each([
    "bytes=0-1,2-3",
    "bytes=100-",
    "bytes=8-2",
    "bytes=-0",
    "bytes=-",
    "bytes=a-b",
    "items=0-1",
    "bytes=999999999999999999999-",
  ])("rejects malformed/unsafe range %s", (header) => {
    expect(() => parseDanceLiveRange(header, 100)).toThrow();
  });
  it("places disk media outside the public tree and rejects a dangerous override", () => {
    const oldMedia = process.env.MEDIA_STORAGE_PATH,
      oldDance = process.env.DANCE_LIVE_STORAGE_PATH;
    try {
      process.env.MEDIA_STORAGE_PATH = "/tmp/dance-test/public";
      delete process.env.DANCE_LIVE_STORAGE_PATH;
      expect(danceLiveStorageRoot()).toBe("/tmp/dance-test/dance-live-private");
      process.env.DANCE_LIVE_STORAGE_PATH = "/tmp/dance-test/public/private";
      expect(() => danceLiveStorageRoot()).toThrow(/separate/);
      process.env.DANCE_LIVE_STORAGE_PATH = pathResolvePublic();
      expect(() => danceLiveStorageRoot()).toThrow(/separate/);
    } finally {
      if (oldMedia === undefined) delete process.env.MEDIA_STORAGE_PATH;
      else process.env.MEDIA_STORAGE_PATH = oldMedia;
      if (oldDance === undefined) delete process.env.DANCE_LIVE_STORAGE_PATH;
      else process.env.DANCE_LIVE_STORAGE_PATH = oldDance;
    }
  });
});
function pathResolvePublic(): string {
  return `${process.cwd()}/client/public/dance`;
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import { appRouter } from "./routers";
import * as db from "./db";
import * as email from "./email";
import { CHILD_SAFETY_CONTACT, CHILD_SAFETY_SUPPORT_TOPIC } from "../shared/childSafety";

const mocks = vi.hoisted(() => ({ sendMail: vi.fn(async (_message: Record<string, unknown>) => ({ messageId: "mock-only" })) }));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(() => ({ sendMail: mocks.sendMail })),
    createTestAccount: vi.fn(() => { throw new Error("External mail account creation is forbidden in this test"); }),
    getTestMessageUrl: vi.fn(() => false),
  },
}));

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("SMTP_HOST", "smtp.invalid");
  vi.stubEnv("SMTP_USER", "mock@example.test");
  vi.stubEnv("SMTP_PASS", "mock-only-not-a-real-credential");
  vi.stubEnv("SMTP_PORT", "587");
  mocks.sendMail.mockClear();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

function context(): TrpcContext {
  return {
    user: null,
    req: { headers: {}, protocol: "https", socket: { remoteAddress: "test-registration-gate" } } as TrpcContext["req"],
    res: { cookie: vi.fn(), clearCookie: vi.fn() } as unknown as TrpcContext["res"],
  };
}
const credentials = { name: "Harmless Test", email: "harmless@example.test", password: "harmless-test-only", origin: "https://www.facingface.com" };

describe("real registration router with mocked side effects", () => {
  it.each([undefined, false, "true", 1, null])("rejects %s before database lookup, account creation or email", async (accepted) => {
    const lookup = vi.spyOn(db, "getUserByEmail").mockResolvedValue(undefined);
    const create = vi.spyOn(db, "createEmailUser").mockResolvedValue(undefined);
    const send = vi.spyOn(email, "sendVerificationEmail").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(context());
    const payload = accepted === undefined ? credentials : { ...credentials, ageDeclarationAccepted: accepted };
    await expect(caller.auth.register(payload as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(lookup).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("accepts literal true while preserving email verification and collecting no birth fields", async () => {
    vi.spyOn(db, "getUserByEmail").mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 9001 } as never);
    const create = vi.spyOn(db, "createEmailUser").mockResolvedValue(undefined);
    const token = vi.spyOn(db, "setVerificationToken").mockResolvedValue(undefined);
    const send = vi.spyOn(email, "sendVerificationEmail").mockResolvedValue(undefined);
    const ctx = context();
    const result = await appRouter.createCaller(ctx).auth.register({ ...credentials, ageDeclarationAccepted: true });
    expect(result).toEqual({ success: true, needsVerification: true });
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0]).toMatchObject({ name: credentials.name, email: credentials.email });
    expect(create.mock.calls[0][0]).not.toHaveProperty("birthYear");
    expect(create.mock.calls[0][0]).not.toHaveProperty("dateOfBirth");
    expect(token).toHaveBeenCalledWith(9001, expect.any(String));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: credentials.email, verifyUrl: expect.stringContaining("https://www.facingface.com/verify-email?") }));
    expect(ctx.res.cookie).not.toHaveBeenCalled();
  });
});

describe("child-safety email alerts with a mocked transporter", () => {
  it("sends content identifiers to the designated contact without sensitive text or previews", async () => {
    await email.sendReportEmail({ reporterName: "Test Reporter", reporterEmail: "reporter@example.test", contentType: "post", contentId: 123, reason: "child_safety", description: "SENSITIVE_TEST_DESCRIPTION", reportedUserName: "Test Account", contentPreview: "SENSITIVE_TEST_PREVIEW" });
    expect(mocks.sendMail).toHaveBeenCalledOnce();
    const message = mocks.sendMail.mock.calls[0][0];
    expect(message.to).toBe(CHILD_SAFETY_CONTACT);
    expect(message.text).toContain("Content ID: 123");
    expect(message.text).toContain("https://www.facingface.com/admin");
    expect(JSON.stringify(message)).not.toContain("SENSITIVE_TEST_DESCRIPTION");
    expect(JSON.stringify(message)).not.toContain("SENSITIVE_TEST_PREVIEW");
    expect(message.text).toContain("does not constitute a report to authorities");
  });

  it("notifies the support administrator and safety contact without copying the report message", async () => {
    await email.sendSupportMessageEmail({ adminEmail: "admin@example.test", adminName: "Test Admin", senderName: "Test Reporter", senderEmail: "reporter@example.test", topic: CHILD_SAFETY_SUPPORT_TOPIC, message: "SENSITIVE_TEST_MESSAGE" });
    const message = mocks.sendMail.mock.calls[0][0];
    expect(message.to).toEqual(["admin@example.test", CHILD_SAFETY_CONTACT]);
    expect(message.text).toContain("https://www.facingface.com/contact-support");
    expect(JSON.stringify(message)).not.toContain("SENSITIVE_TEST_MESSAGE");
  });

  it("preserves the existing ordinary support-email behavior", async () => {
    await email.sendSupportMessageEmail({ adminEmail: "admin@example.test", adminName: "Test Admin", senderName: "Test Reporter", senderEmail: "reporter@example.test", topic: "General Inquiry", message: "HARMLESS_ORDINARY_MESSAGE" });
    const message = mocks.sendMail.mock.calls[0][0];
    expect(message.to).toBe("admin@example.test");
    expect(message.text).toContain("HARMLESS_ORDINARY_MESSAGE");
    expect(message.subject).toBe("[FacingFace Support] New message: General Inquiry");
  });
});

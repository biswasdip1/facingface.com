import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { readFileSync } from "node:fs";
import { registrationInputSchema, SIGNUP_AGE_DECLARATION } from "../shared/registration";
import { CHILD_SAFETY_CONTACT, CHILD_SAFETY_INTRO, CHILD_SAFETY_SECTIONS, CHILD_SAFETY_SUPPORT_TOPIC } from "../shared/childSafety";
import { escapeSafetyHtml, registerChildSafetyPage, renderChildSafetyHtml } from "./childSafetyPage";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const valid = { name: "Test Member", email: "member@example.test", password: "test-password-only", origin: "https://www.facingface.com", ageDeclarationAccepted: true };
let server: Server | undefined;
afterEach(async () => { if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve())); server = undefined; });

describe("privacy-preserving sign-up eligibility", () => {
  it("rejects missing, false and coerced affirmation", () => {
    const { ageDeclarationAccepted, ...without } = valid;
    expect(registrationInputSchema.safeParse(without).success).toBe(false);
    for (const value of [false, "true", 1, null, "false"]) expect(registrationInputSchema.safeParse({ ...valid, ageDeclarationAccepted: value }).success).toBe(false);
  });
  it("accepts literal true without collecting a date of birth", () => {
    const result = registrationInputSchema.parse(valid);
    expect(result.ageDeclarationAccepted).toBe(true);
    expect(Object.keys(registrationInputSchema.shape)).not.toContain("birthYear");
    expect(Object.keys(registrationInputSchema.shape)).not.toContain("dateOfBirth");
    expect(registrationInputSchema.parse({ ...valid, birthYear: 1990 })).not.toHaveProperty("birthYear");
  });
  it("preserves existing credential validation", () => {
    expect(registrationInputSchema.safeParse({ ...valid, email: "invalid" }).success).toBe(false);
    expect(registrationInputSchema.safeParse({ ...valid, password: "short" }).success).toBe(false);
    expect(registrationInputSchema.safeParse({ ...valid, name: "a" }).success).toBe(false);
  });
  it("blocks sign-up in both the UI and the server input contract", () => {
    const landing = read("client/src/pages/Landing.tsx");
    expect(landing).toContain("setAgeDeclarationAccepted] = useState(false)");
    expect(landing).toContain('id="signup-age-declaration"');
    expect(landing).toContain("registerMutation.isPending || !ageDeclarationAccepted");
    expect(landing).toContain("ageDeclarationAccepted: true");
    expect(landing).toContain("SIGNUP_GUARDIAN_DECLARATION");
    expect(SIGNUP_AGE_DECLARATION).toContain("13 years old or older");
    expect(read("server/routers.ts")).toContain(".input(registrationInputSchema)");
  });
});

describe("public child-safety standards", () => {
  it("contains specific CSAE prohibitions and a responsible contact", () => {
    const html = renderChildSafetyHtml();
    expect(html).toContain("child sexual abuse and exploitation (CSAE)");
    expect(html).toContain("child sexual abuse material (CSAM)");
    expect(html).toContain(CHILD_SAFETY_CONTACT);
    expect(html).toContain("Grooming");
    expect(html).toContain("Sextortion");
    expect(html).toContain("National Center for Missing");
    expect(html).toContain("not automatically performed by the app");
    expect(html).not.toContain("<script");
    for (const section of CHILD_SAFETY_SECTIONS) expect(html).toContain(`id="${section.id}"`);
    expect(CHILD_SAFETY_INTRO).toContain("anyone under 18");
  });
  it("escapes HTML-special characters", () => {
    expect(escapeSafetyHtml('<script>"unsafe" & \'x\'</script>')).toBe("&lt;script&gt;&quot;unsafe&quot; &amp; &#39;x&#39;&lt;/script&gt;");
  });
  it("serves full HTML without authentication, cookies or JavaScript", async () => {
    const app = express();
    registerChildSafetyPage(app);
    app.use((_req, res) => res.status(401).send("authentication gate"));
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server!.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test port");
    for (const path of ["/child-safety", "/child-safety/", "/child-safety?from=play"]) {
      const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/html");
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
      expect(await response.text()).toContain(CHILD_SAFETY_CONTACT);
    }
  });
  it("registers the policy route before authentication and SPA fallbacks", () => {
    const app = read("client/src/App.tsx").split("function Router()")[1];
    expect(app.indexOf('path === "/child-safety"')).toBeLessThan(app.indexOf("<AuthGate>"));
    const server = read("server/_core/index.ts");
    expect(server.indexOf("registerChildSafetyPage(app)")).toBeLessThan(server.indexOf("registerOAuthRoutes(app)"));
    expect(server.indexOf("registerChildSafetyPage(app)")).toBeLessThan(server.indexOf("serveStatic(app)"));
  });
  it("links to the standards from sign-up, terms, help and the public footer", () => {
    for (const file of ["pages/Landing.tsx", "pages/Terms.tsx", "pages/Help.tsx", "components/LegalPage.tsx"]) expect(read(`client/src/${file}`)).toContain("/child-safety");
  });
});

describe("specific in-app child-safety reporting", () => {
  it("exposes post and comment reasons accepted by the server", () => {
    for (const file of ["PostCard.tsx", "CommentSection.tsx"]) {
      const source = read(`client/src/components/${file}`);
      expect(source).toContain('<SelectItem value="child_safety">');
      expect(source).toContain("not copies of suspected illegal material");
    }
    expect(read("server/routers.ts").match(/reason: z.enum\(\["child_safety"/g)).toHaveLength(2);
    expect(read("client/src/pages/Admin.tsx")).toContain('child_safety: "Child Safety / Abuse or Exploitation"');
  });
  it("uses the existing support inbox and a safe child-safety deep link", () => {
    const source = read("client/src/pages/ContactSupport.tsx");
    expect(source).toContain("CHILD_SAFETY_SUPPORT_TOPIC");
    expect(source).toContain('get("topic") === "child-safety"');
    expect(source).toContain("trpc.support.submit.useMutation");
    expect(CHILD_SAFETY_SUPPORT_TOPIC.length).toBeLessThan(200);
    expect(read("server/db.ts")).toContain("await db.insert(supportMessages)");
  });
});

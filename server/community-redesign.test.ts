import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

describe("FacingFace member redesign contracts", () => {
  it("scopes shared tokens to authenticated members and retains all theme variants", () => {
    const css = read("client/src/components/community-design.css");
    const app = read("client/src/App.tsx");
    expect(app).toContain("CommunityDesignScope");
    expect(app).toContain('document.documentElement.dataset.ffExperience = "member"');
    expect(app).toContain('delete document.documentElement.dataset.ffExperience');
    expect(css).toContain(':root[data-ff-experience="member"]');
    for (const theme of ["lightblue", "beige", "lightdark", "darkblue"]) expect(css).toContain(`.theme-${theme}`);
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain(":focus-visible");
    expect(css).toContain('url("/fonts/manrope-latin-variable.woff2")');
  });
  it("keeps explicit seven-type reactions and visible totals separate from the action dock", () => {
    const code = read("client/src/components/PostCard.tsx");
    expect(code).toContain('aria-label="Choose a reaction"');
    expect(code).toContain("aria-expanded={showPicker}");
    for (const type of ["like", "love", "haha", "wow", "sad", "angry", "seen"]) expect(code).toContain(`type: "${type}"`);
    expect(code).toContain('event.key === "Escape"');
    expect(code).toContain('className="ff-post-reaction-summary"><PostReactionSummary');
    expect(code).toContain("trpc.postReactions.set.useMutation");
    expect(code).toContain("trpc.bookmarks.toggle.useMutation");
    expect(code).toContain("<CommentSection");
  });
  it("keeps chronological Latest default, explicit recommendations and real discovery destinations", () => {
    const code = read("client/src/pages/Feed.tsx");
    expect(code).toMatch(/useState<"latest" \| "forYou">\("latest"\)/);
    expect(code).toContain("<ForYouFeed");
    expect(code).toContain('disabled: isNativeApp()');
    for (const route of ["/p", "/g", "/events"]) expect(code).toContain(`href="${route}"`);
    expect(code).toContain('role="tablist"');
  });
  it("keeps sample authentication and data outside production entrypoints", () => {
    for (const entry of ["client/src/App.tsx", "client/src/main.tsx", "server/_core/index.ts", "vite.config.ts", "package.json", "render.yaml"]) {
      const code = read(entry);
      expect(code).not.toContain("qa/preview");
      expect(code).not.toContain("ff_preview_guest");
      expect(code).not.toContain("preview-101");
    }
    expect(read("qa/preview.mjs")).toContain("Live backend is NOT connected");
  });
});

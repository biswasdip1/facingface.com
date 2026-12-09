import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import * as cheerio from "cheerio";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  prepare: vi.fn(),
  publish: vi.fn(),
  discard: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      client: {
        danceLive: {
          prepare: { mutate: fixture.prepare },
          publish: { mutate: fixture.publish },
          discard: { mutate: fixture.discard },
        },
      },
    }),
  },
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 7 } }),
}));
import DanceStudio from "../client/src/components/danceLive/DanceStudio";
const source = readFileSync(
  new URL(
    "../client/src/components/danceLive/DanceStudio.tsx",
    import.meta.url,
  ),
  "utf8",
);
beforeAll(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", fixture.fetch);
});
afterAll(() => vi.unstubAllGlobals());
const render = () =>
  cheerio.load(renderToStaticMarkup(React.createElement(DanceStudio)));

describe("Actual DanceStudio SSR, no live APIs or browser", () => {
  it("renders a labelled studio and accessible camera/upload controls without recording or fetching", () => {
    const $ = render();
    expect($('section[aria-label="Dance studio"]')).toHaveLength(1);
    expect($("h2").text()).toBe("Create a dance");
    expect(
      $("button").filter((_, node) =>
        $(node).text().includes("Record with camera"),
      ),
    ).toHaveLength(1);
    expect(
      $("button").filter((_, node) => $(node).text().includes("Upload video")),
    ).toHaveLength(1);
    const input = $('input[type="file"]');
    expect(input.attr("accept")).toContain("video/webm");
    expect($(`label[for="${input.attr("id")}"]`).text()).toContain("32 MB");
    expect(fixture.fetch).not.toHaveBeenCalled();
    expect(fixture.prepare).not.toHaveBeenCalled();
    expect(fixture.publish).not.toHaveBeenCalled();
  });
  it("starts Public, only offers Public/Private, and never defaults to Feed publication", () => {
    const $ = render();
    const audience = $("select").filter(
      (_, node) => $(node).find('option[value="public"]').length > 0,
    );
    expect(audience.find("option")).toHaveLength(2);
    expect(audience.find("option[selected]").val()).toBe("public");
    const feed = $("label").filter((_, node) =>
      $(node).text().includes("Also post to my Feed"),
    );
    expect(feed.find("input").attr("checked")).toBeUndefined();
    expect($("section").text()).toContain("accepted friends");
    expect($("section").text()).toContain("owner-only");
  });
  it("requires a source/export and explicit rule acknowledgment before Publish", () => {
    const $ = render();
    const button = $("button").filter(
      (_, node) => $(node).text() === "Publish",
    );
    expect(button.attr("disabled")).toBeDefined();
    expect($("textarea").attr("maxlength")).toBe("500");
    const rules = $("label").filter((_, node) =>
      $(node).text().includes("I have reviewed"),
    );
    expect(rules.find("input").attr("checked")).toBeUndefined();
    expect($("section").text()).toMatch(
      /No nudity, explicit adult content or profane language/,
    );
    expect($("section").text()).toContain("administrator review");
  });
  it("uses theme tokens and contains no eager audio, camera or remote imagery", () => {
    const $ = render();
    expect($("section").attr("class")).toContain("bg-card");
    expect($("section").attr("class")).toContain("border-border");
    expect($("img, audio, video")).toHaveLength(0);
    expect($("select").find('option[value=""]').text()).toContain(
      "No added music",
    );
    expect(
      $("input[type=range]").filter((_, node) => $(node).attr("max") === "1"),
    ).toHaveLength(2);
  });
});

describe("Studio integration boundaries", () => {
  it("uses the typed real danceLive API and published DTO IDs, with no Feed mutation", () => {
    expect(source).toContain("api.danceLive.prepare.mutate");
    expect(source).toContain("api.danceLive.publish.mutate");
    expect(source).toContain("api.danceLive.discard.mutate");
    expect(source).toContain("clipId: clip.clipId");
    expect(source).not.toMatch(/\bas any\b/);
    expect(source).not.toContain("posts.create");
  });
  it("renders the exported URL without CSS effects and loads samples only after selection", () => {
    expect(source).toContain("src={prepared.videoUrl}");
    expect(source).toContain("style={rawEffects[effect]}");
    expect(source).toContain('preload="none"');
    expect(source).toContain("/dance-live/music/catalog.json");
    expect(source).toContain("if (!mounted.current || !work.current())");
  });
  it("owns permission-pending cleanup, source URL revocation, and stale draft discard", () => {
    expect(source).toContain('window.addEventListener("pagehide"');
    expect(source).toContain('window.removeEventListener("pagehide"');
    expect(source).toContain("capture.current?.cancel()");
    expect(source).toContain("URL.revokeObjectURL");
    expect(source).toContain("discard.current(result.clipId)");
  });
});

import { withoutPostPermalinkEdits } from "./test-support/post-permalink";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import postcss from "postcss";
import { pageBannerHooks, withoutPageBannerLayout } from "./test-support/page-banner-layout";

// Offline source/CSS contracts: no backend, authentication or writes.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const page = read("client/src/pages/PageView.tsx");
const css = postcss.parse(read("client/src/components/page-banner.css"));
const declarations = (selector: string, mobile = false) => {
  const values: Record<string, string> = {};
  css.walkRules(rule => {
    if (!rule.selectors.includes(selector)) return;
    const isMobile = rule.parent?.type === "atrule" && (rule.parent as postcss.AtRule).params === "(max-width: 767px)";
    if (mobile ? !isMobile : rule.parent?.type !== "root") return;
    rule.walkDecls(decl => { values[decl.prop] = decl.value; });
  });
  return values;
};

describe("Page-only complete banner and mobile identity", () => {
  it("recovers the exact prior Page implementation after removing only approved CSS hooks/import", () => {
    expect(hash(withoutPageBannerLayout(withoutPostPermalinkEdits("client/src/pages/PageView.tsx", page)))).toBe("3926203e95c89adbc881d26148a0caed73c552c2c1b1fffb8903a8669fe21698");
    expect(page.match(/import "@\/components\/page-banner\.css";/g)).toHaveLength(1);
    for (const hook of pageBannerHooks) expect(page.split(`className="${hook} `).length - 1, hook).toBe(1);
  });

  it("leaves Public Group, personal Profile, composer and global theme/layout source byte-identical", () => {
    const frozen = {
      "client/src/pages/GroupView.tsx": "ef7075f9c7cb3689b9da84d27d52259c46d62ca41e17492e46c668c9965888ef",
      "client/src/pages/Profile.tsx": "e6f23eb0dfbdad52cf44d27271bb5922035cd55195e55663c8cafb5b5926e726",
      "client/src/components/CreatePost.tsx": "066d0fc60f1c07bedb63b5e23bd77743582dd8d889f471410490528f13d033d3",
      "client/src/components/profile-community.css": "a44b42a5c04eb5fcf4ca108cf01f2147234bdb4a73d61c4c8b5c62f0fe685260",
      "client/src/components/community-design.css": "bea021713a2db52011a1a4005a050b25ec2dde45515eeba2313f338cf592c51d",
      "client/src/components/community-themes.css": "ad6c4d360fb19d00c897591bc3ea73f49be03fa606615476df77c55ef51a170b",
      "client/src/components/composer-entry.css": "3f093fcab16aeff7c15ebda6134402d84b9c1b074f00c13160b1c08aab68a4d4",
      "client/src/index.css": "533e35688f9e84ef0a08a68cfd85eeb0573a9a908425e3d20400e1f3b8406604",
      "client/src/main.tsx": "07723befa8eb3e9903d4d1c8d7bbf58b33f0ec9573f5f41704664f57b1110c8b",
    };
    for (const [file, baseline] of Object.entries(frozen)) expect(hash(read(file)), file).toBe(baseline);
  });

  it("scopes every new style to Page markup, including the uniquely scoped portal preview", () => {
    css.walkRules(rule => {
      for (const selector of rule.selectors) {
        expect(selector.startsWith(".ff-page-view ") || selector.startsWith(".ff-page-cover-preview"), selector).toBe(true);
      }
    });
    expect(read("client/src/pages/GroupView.tsx")).not.toContain("ff-page-view");
    expect(read("client/src/pages/Profile.tsx")).not.toContain("ff-page-view");
  });

  it("fits complete artwork with responsive height rather than cropping it to a fixed stage", () => {
    const image = declarations(".ff-page-view .ff-community-banner-image");
    expect(image["object-fit"]).toBe("contain");
    expect(image.height).toBe("auto");
    expect(image.width).toBe("100%");
    expect(image["max-height"]).toBe("420px");
    expect(declarations(".ff-page-view .ff-community-banner-image", true)["max-height"]).toBe("280px");
    expect(declarations(".ff-page-view .ff-community-banner:has(> .ff-community-banner-image)").height).toBe("auto");
  });

  it("places mobile identity below the logo, full width and left-aligned without banner overlap", () => {
    const header = declarations(".ff-page-view .ff-page-header");
    expect(header["margin-top"]).toBe("0");
    expect(header["margin-left"]).toBe("0");
    expect(header["margin-right"]).toBe("0");
    expect(header["text-align"]).toBe("left");
    expect(declarations(".ff-page-view .ff-page-logo")["margin-top"]).toBe("0");
    expect(declarations(".ff-page-view .ff-page-header-layout", true)["flex-direction"]).toBe("column");
    expect(declarations(".ff-page-view .ff-page-info", true).width).toBe("100%");
  });

  it("wraps long details and clickable websites without changing their content or targets", () => {
    expect(declarations(".ff-page-view .ff-page-info :is(h1, p, a)")["overflow-wrap"]).toBe("anywhere");
    expect(declarations(".ff-page-view .ff-page-meta > *")["max-width"]).toBe("100%");
    expect(declarations(".ff-page-view .ff-page-meta > a").display).toBe("block");
    expect(page).toContain("href={page.website}");
    expect(page).toContain('rel="noopener noreferrer"');
    expect(declarations(".ff-page-view .ff-community-header-actions")["flex-wrap"]).toBe("wrap");
  });

  it("keeps existing cover upload controls below artwork and shows complete artwork in the editor", () => {
    const control = declarations(".ff-page-view .ff-community-banner:has(> .ff-community-banner-image) > button");
    expect(control.position).toBe("relative");
    expect(control.bottom).toBe("auto");
    expect(declarations(".ff-page-cover-preview:has(> img)").height).toBe("auto");
    expect(declarations(".ff-page-cover-preview > img")["object-fit"]).toBe("contain");
    expect(page).toContain("disabled={uploadCoverMutation.isPending}");
    expect(page).toContain("onClick={() => coverInputRef.current?.click()}");
  });
});

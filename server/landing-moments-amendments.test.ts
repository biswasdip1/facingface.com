import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import postcss, { type Rule } from "postcss";
import ts from "typescript";

/** Latest two amendments only. Source/AST contracts, not browser evidence.
 * No backend imports, database connections, uploads, real mutations or fixtures
 * are executed here. Runtime checks belong to qa/landing_moments_checks.py.
 */
const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const context = read("client/src/contexts/ThemeModeContext.tsx");
const landing = read("client/src/pages/Landing.tsx");
const preview = read("client/src/components/LandingPostPreview.tsx");
const landingCss = postcss.parse(read("client/src/pages/Landing.module.css"));
const feed = read("client/src/pages/Feed.tsx");
const stories = read("client/src/components/StoryBar.tsx");
const storyCss = postcss.parse(read("client/src/components/story-preview.css"));
const palettes = {
  white: "#ffffff",
  lightblue: "#f1f6fc",
  beige: "#f3eee4",
  lightdark: "#172622",
  darkblue: "#0b1424",
  red: "#fff3f4",
} as const;

function rulesWithSelector(root: postcss.Root, selector: string): Rule[] {
  const result: Rule[] = [];
  root.walkRules(rule => {
    if (rule.selectors.includes(selector)) result.push(rule);
  });
  return result;
}
function declaration(rule: Rule, property: string): string | undefined {
  let value: string | undefined;
  rule.walkDecls(property, decl => { value = decl.value; });
  return value;
}
function jsxTags(source: string, name: string) {
  const file = ts.createSourceFile("contract.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const result: (ts.JsxOpeningElement | ts.JsxSelfClosingElement)[] = [];
  const walk = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(file) === name) {
      result.push(node);
    }
    ts.forEachChild(node, walk);
  };
  walk(file);
  return result;
}
function attributes(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement) {
  return Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute).map(attribute => [
    attribute.name.getText(), attribute.initializer?.getText() ?? true,
  ]));
}

// White remains the member default. Blue is ONLY the visitor default before
// an explicit valid choice; a White click is meaningful even if state is White.
describe("visitor palette preferences are explicit and independent of member default", () => {
  it("registers exactly the six retained theme keys", () => {
    const registered = context.match(/const ALL_THEMES[^=]*=\s*\[([^\]]+)\]/)?.[1];
    expect(registered).toBeDefined();
    expect([...registered!.matchAll(/"([a-z]+)"/g)].map(match => match[1])).toEqual(Object.keys(palettes));
    const modes = context.match(/export type ThemeMode\s*=([^;]+);/)?.[1];
    expect([...modes!.matchAll(/"([a-z]+)"/g)].map(match => match[1])).toEqual(Object.keys(palettes));
  });

  it("keeps the default member mode White and tracks whether a valid saved preference exists", () => {
    expect(context).toContain("hasThemePreference: boolean");
    expect(context).toMatch(/themeMode:\s*"white"/);
    expect(context).toMatch(/storedTheme\s*\?\?\s*"white"/);
    expect(context).toContain('localStorage.getItem("facingface-theme")');
    expect(context).toMatch(/ALL_THEMES\.includes\(stored\)/);
    expect(context).toMatch(/useState\(storedTheme\s*!==\s*null\)/);
    expect(context).toMatch(/visitorThemeMode\s*=\s*hasThemePreference\s*\?\s*themeMode\s*:\s*"lightblue"/);
  });

  it("marks an explicit White choice before attempting persistence, even when the theme state is unchanged", () => {
    const setter = context.slice(context.indexOf("const setThemeMode ="), context.indexOf("useEffect(() =>"));
    expect(setter).toContain("setThemeModeState(mode)");
    expect(setter).toContain("setHasThemePreference(true)");
    expect(setter).toContain('localStorage.setItem("facingface-theme", mode)');
    expect(setter.indexOf("setHasThemePreference(true)")).toBeLessThan(setter.indexOf("localStorage.setItem"));
    expect(setter).not.toMatch(/if\s*\(\s*(?:mode\s*===\s*themeMode|themeMode\s*===\s*mode)/);
    expect(context).toMatch(/value=\{\{[^}]*hasThemePreference[^}]*visitorThemeMode/);
  });

  it("does not persist an implicit visitor or member default from the root-class effect", () => {
    const effect = context.slice(context.indexOf("useEffect(() =>"), context.indexOf("return ("));
    expect(effect).toContain("root.classList.add(`theme-${themeMode}`)");
    expect(effect).not.toContain("localStorage.setItem");
    expect(effect).not.toContain('setThemeMode("lightblue")');
    expect(context.match(/localStorage\.setItem\(/g)).toHaveLength(1);
  });

  it("uses the same effective visitor theme for landing metadata and pressed buttons without remounting auth", () => {
    expect(landing).toContain("data-landing-theme={visitorThemeMode}");
    expect(landing).toMatch(/const\s*\{\s*visitorThemeMode\s*\}\s*=\s*useThemeMode\(\)/);
    expect(preview).toContain("aria-pressed={visitorThemeMode === mode}");
    expect(preview).toContain("onClick={() => setThemeMode(mode)}");
    const landingRoot = jsxTags(landing, "div").find(node => "data-landing-theme" in attributes(node));
    expect(landingRoot).toBeDefined();
    expect(attributes(landingRoot!)).not.toHaveProperty("key");
    for (const form of [...jsxTags(landing, "LoginForm"), ...jsxTags(landing, "SignupForm")]) {
      expect(attributes(form)).not.toHaveProperty("key");
    }
  });
});

describe("landing recolours the actual scoped page, not only the swatch buttons", () => {
  it.each(Object.entries(palettes))("declares the distinct %s canvas and complete surface/text tokens", (mode, canvas) => {
    const rules = rulesWithSelector(landingCss, `.page[data-landing-theme="${mode}"]`);
    expect(rules).toHaveLength(1);
    expect(declaration(rules[0], "--l-bg")).toBe(canvas);
    for (const name of ["text", "muted", "accent", "card", "field", "panel", "border", "glow"]) {
      expect(declaration(rules[0], `--l-${name}`)).toBeTruthy();
    }
    expect(declaration(rules[0], "color-scheme")).toBe(["lightdark", "darkblue"].includes(mode) ? "dark" : "light");
    expect(rules[0].selector).not.toContain(":root");
  });

  it("removes the blue glow in White and drives the page background from the scoped canvas/glow", () => {
    const white = rulesWithSelector(landingCss, '.page[data-landing-theme="white"]')[0];
    expect(declaration(white, "--l-glow")).toBe("transparent");
    const page = rulesWithSelector(landingCss, ".page")[0];
    expect(declaration(page, "background")).toContain("var(--l-bg)");
    expect(declaration(page, "background")).toContain("var(--l-glow)");
    expect(declaration(page, "background")).not.toMatch(/#deebf9|rgb\(222/);
    const card = rulesWithSelector(landingCss, ".secondaryButton")[0];
    expect(declaration(card, "background")).toBe("var(--l-card)");
  });
});

describe("Little moments uses large paused media cards without changing compact chat", () => {
  it("uses card in both existing Home story slots and retains Messenger's explicit compact call", () => {
    const home = jsxTags(feed, "StoryBar");
    expect(home).toHaveLength(2);
    expect(home.map(node => attributes(node).variant)).toEqual(['"card"', '"card"']);
    const messenger = jsxTags(read("client/src/pages/Messenger.tsx"), "StoryBar");
    expect(messenger).toHaveLength(1);
    expect(attributes(messenger[0]).variant).toBe('"compact"');
    expect(stories).toContain('data-story-variant={variant}');
    expect(stories).toContain('variant?: "card" | "compact"');
  });

  it("marks only the thumbnail video muted, inline and metadata-only, with no autoplay", () => {
    const thumbnails = jsxTags(stories, "video").filter(node => attributes(node).className === '"ff-story-video-preview"');
    expect(thumbnails).toHaveLength(1);
    const props = attributes(thumbnails[0]);
    expect(props.muted).toBe(true);
    expect(props.playsInline).toBe(true);
    expect(props.preload).toBe('"metadata"');
    expect(props).not.toHaveProperty("autoPlay");
    expect(props).not.toHaveProperty("loop");
    expect(props).toHaveProperty("onLoadedMetadata");
    expect(props).toHaveProperty("onLoadedData");
    expect(props).toHaveProperty("onSeeked");
    expect(props).toHaveProperty("data-ready");
  });

  it("lazily decodes a paused near-first frame with a fallback, only in the card variant", () => {
    const component = stories.slice(stories.indexOf("function VideoStoryPreview("), stories.indexOf("export function StoryBar("));
    expect(component).toContain("IntersectionObserver");
    expect(component).toContain('rootMargin: "160px"');
    expect(component).toContain("observer.disconnect()");
    expect(component).toContain("visible && !failed && <video");
    expect(component).toContain("video.currentTime = Math.min(0.12, video.duration / 4)");
    expect(component).toContain("Number.isFinite(video.duration)");
    expect(component).toContain("ff-story-preview-fallback");
    expect(component).not.toMatch(/\.play\(|preload="auto"|autoPlay|<canvas|toDataURL/);
    expect(stories).toMatch(/!isCompact\s*&&\s*firstStory\?\.mediaType\s*===\s*"video"\s*\?\s*\(/);
    expect(jsxTags(stories, "VideoStoryPreview")).toHaveLength(2);
    expect(stories).toContain('!isCompact && ownStories[0]?.mediaType === "video"');
    expect(stories).toContain('isCompact || ownStories[0]?.mediaType !== "video"');
    expect(stories).toContain('className="ff-story-video-indicator"');
  });

  it("scopes size changes to Little moments card strips and does not restyle compact/chat layouts", () => {
    expect(stories).toMatch(/import\s+["'][^"']*story-preview\.css["']/);
    const selectors: string[] = [];
    storyCss.walkRules(rule => { selectors.push(...rule.selectors); });
    for (const selector of selectors) {
      expect(selector).toMatch(/^\.ff-story-(?:card|video-preview|video-indicator|preview-fallback)\b/);
      expect(selector).not.toMatch(/messenger|\.chat|\[data-story-variant="compact"\]/i);
    }
    const sizeRules: Rule[] = [];
    storyCss.walkRules(rule => {
      if (rule.nodes.some(node => node.type === "decl" && ["width", "min-width", "height", "border-radius"].includes(node.prop)) &&
          rule.selector.includes(".ff-story-thumbnail")) sizeRules.push(rule);
    });
    expect(sizeRules.length).toBeGreaterThanOrEqual(2);
    for (const rule of sizeRules) expect(rule.selector).toContain('.ff-story-strip[data-story-variant="card"]');
  });

  it("declares 128×176 desktop and 112×156 mobile rectangles without shrinking the scroll strip", () => {
    const rules = rulesWithSelector(storyCss, '.ff-story-card .ff-story-strip[data-story-variant="card"] .ff-story-thumbnail');
    const desktop = rules.find(rule => rule.parent?.type === "root");
    const mobile = rules.find(rule => rule.parent?.type === "atrule");
    expect(desktop).toBeDefined();
    expect(mobile).toBeDefined();
    expect(declaration(desktop!, "width")).toBe("128px");
    expect(declaration(desktop!, "height")).toBe("176px");
    expect(declaration(mobile!, "width")).toBe("112px");
    expect(declaration(mobile!, "height")).toBe("156px");
    expect(declaration(desktop!, "border-radius")).not.toContain("%");
    expect(declaration(mobile!, "border-radius")).not.toContain("%");
    expect(stories).toContain("ff-story-strip flex gap-3 overflow-x-auto");
    expect(stories).toContain("ff-story-tile flex flex-col");
    expect(stories).toContain("flex-shrink-0");
  });

  it("retains named story buttons, viewed status and creation cancel instead of invoking uploads from thumbnails", () => {
    expect(stories).toContain('aria-label={`View ${firstStory?.mediaType === "video" ? "video " : ""}story by ${author?.name ?? "User"}`}');
    expect(stories).toContain("data-viewed={allViewed}");
    expect(stories).toContain('aria-label={hasOwnStory ? "View your story" : "Create a story"}');
    expect(stories).toContain('aria-label="Close story"');
    const storyBar = stories.slice(stories.indexOf("export function StoryBar("));
    expect(storyBar).toContain("setCreateOpen(true)");
    expect(storyBar).toContain("openStoryForAuthor(authorId)");
    expect(storyBar).not.toContain("uploadMedia.mutate");
    expect(storyBar).not.toContain("createStory.mutate");
    expect(stories).toContain("disabled={!file || uploading}");
    expect(stories).toMatch(/onClick=\{onClose\}>\s*Cancel/);
  });
});

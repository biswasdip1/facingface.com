import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import ts from "typescript";
import postcss from "postcss";

// Pure source contracts; no backend import, browser, mutation or network call.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const composer = () => read("client/src/components/CreatePost.tsx");
const declarations = (file: string, selector: string, mobile = false) => {
  const values: Record<string, string> = {};
  postcss.parse(read(file)).walkRules(rule => {
    if (!rule.selectors.includes(selector)) return;
    const isMobile = rule.parent?.type === "atrule" && (rule.parent as postcss.AtRule).params === "(max-width: 640px)";
    if (mobile ? !isMobile : rule.parent?.type !== "root") return;
    rule.walkDecls(decl => { values[decl.prop] = decl.value; });
  });
  return values;
};
const frozen = {
  "client/src/pages/Profile.tsx": "e6f23eb0dfbdad52cf44d27271bb5922035cd55195e55663c8cafb5b5926e726",
  "server/routers.ts": "00c1e987e2545072ed7071cf119f42e52f6560b92e15eca71d75afa679288ee4",
  "server/db.ts": "cf10a8f3601319c0e4a11ff53969006081ad23ec014214afa702eeeb72837bc2",
  "drizzle/schema.ts": "d08f4a66c5fc79206e493be4e61c323fe44cb85cc91ef2b220ccdec56e6fff4b",
  "package.json": "e2583bffded7d28f3a4175c7570b569f56b33948e7562678f30913217c3b46ec",
  "package-lock.json": "0c37bd5e6b85b5c01f60711665775cae061f7f6beb55cf1faa7e116cf1e2992d",
  "render.yaml": "d83ac36aeacd4d3331d578f6b3769c0955630b6d14105f34ea0787779f628887",
  "client/src/contexts/ThemeModeContext.tsx": "1f20e351a10eccf43acd8d47e949999bb3af080686e497c014186b4a38758b70",
  "client/src/pages/Landing.tsx": "1fa1584e9631670e5fd4f56f64143f105d9442ab1cef495ebb1a56dcb768a511",
  "client/src/components/StoryBar.tsx": "aeed32078f2e8a850e9d09f7005e885f21771e2226309ac553c824bf944458bd",
};

describe("Full-width profile and one visible post composer", () => {
  it("preserves profile handlers, backend/schema, dependencies, Render, themes, landing and stories", () => {
    for (const [file, baseline] of Object.entries(frozen)) expect(hash(read(file)), file).toBe(baseline);
  });

  it("preserves all posting logic and the complete full-editor/discard/tool implementation", () => {
    const source = composer();
    expect(hash(source.split("      {/* Community invitation; every creation tool keeps its existing handler. */}")[0]))
      .toBe("2a2daf2636624f217125786c5f1e49be6b11f287722627484d1d5955080fea91");
    expect(hash(source.split("      {/* ── Full post modal ── */}")[1]))
      .toBe("c987c0180291ed25e986e24a00bf38c340df080d277c34431f79327daafb3816");
  });

  it("hides but does not unmount the inline entry while the full dialog is open", () => {
    expect(composer()).toMatch(/<div hidden=\{modalOpen\} className="ff-community-composer/);
    expect(read("client/src/components/composer-entry.css")).toContain(".ff-community-composer[hidden] { display: none; }");
    expect(composer()).toContain('aria-label="Write a post"');
    expect(composer()).toMatch(/value=\{text\}[\s\S]*?onChange=\{event => setText\(event\.target\.value\)\}/);
  });

  it("provides only a plus icon with an accessible label and the existing editor action", () => {
    const ast = ts.createSourceFile("CreatePost.tsx", composer(), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let control: ts.JsxElement | undefined;
    const visit = (node: ts.Node) => {
      if (ts.isJsxElement(node) && node.openingElement.attributes.properties.some(prop => ts.isJsxAttribute(prop) && prop.name.getText() === "className" && prop.initializer?.getText() === '"ff-composer-entry-continue"')) control = node;
      ts.forEachChild(node, visit);
    };
    visit(ast);
    expect(control).toBeDefined();
    expect(control!.children.filter(ts.isJsxText).map(node => node.text.trim()).join("")).toBe("");
    const source = control!.getText();
    expect(source).toContain("<Plus");
    expect(source).toContain("aria-label=");
    expect(source).toContain('aria-haspopup="dialog"');
    expect(source).toContain("onClick={() => openModal()}");
    expect(source).toContain('type="button"');
    expect(composer()).not.toContain("Type here, then continue to post.");
  });

  it("stacks full-width identity below the avatar and uses smaller unchanged-value statistics", () => {
    const file = "client/src/components/profile-community.css";
    expect(declarations(file, ".ff-community-profile .ff-profile-overview")["grid-template-columns"]).toBe("minmax(0, 1fr)");
    expect(declarations(file, ".ff-community-profile .ff-profile-identity")["flex-direction"]).toBe("column");
    expect(declarations(file, ".ff-community-profile .ff-profile-introduction").width).toBe("100%");
    expect(declarations(file, ".ff-community-profile .ff-profile-bio")["max-width"]).toBe("none");
    const selector = ".ff-community-profile .ff-profile-stat > p:first-child";
    expect(declarations(file, selector)["font-size"]).toBe("16px");
    expect(declarations(file, selector)["font-weight"]).toBe("700");
    expect(declarations(file, selector, true)["font-size"]).toBe("15px");
    expect(read("client/src/pages/Profile.tsx")).toContain('{ label: "Fol.ing", value: followingCount }');
  });

  it("retains keyboard focus as one boundary and a touch-friendly plus target", () => {
    const file = "client/src/components/composer-entry.css";
    const focus = declarations(file, ".ff-community-composer .ff-composer-entry-input:focus-visible");
    expect(focus.outline).toMatch(/^2px solid /);
    expect(focus["outline-offset"]).toBe("0");
    expect(focus["border-color"]).toBe("transparent");
    const plus = declarations(file, ".ff-community-composer .ff-composer-entry-continue");
    expect(plus.width).toBe("44px");
    expect(plus["min-height"]).toBe("44px");
  });
});

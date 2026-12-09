import { withoutPostPermalinkEdits } from "./test-support/post-permalink";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import ts from "typescript";
import postcss from "postcss";

// Read-only source contracts, not backend integration or fresh browser evidence.
// qa/profile_cover_checks.py supplies the parent-run sample-only interaction checks.
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const parse = (file: string) => ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const descendants = (root: ts.Node): ts.Node[] => {
  const found: ts.Node[] = [];
  const visit = (node: ts.Node) => { found.push(node); ts.forEachChild(node, visit); };
  visit(root);
  return found;
};
const opening = (node: ts.Node) => ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : undefined;
const attribute = (node: ts.Node, name: string) => opening(node)?.attributes.properties.find(
  (prop): prop is ts.JsxAttribute => ts.isJsxAttribute(prop) && prop.name.getText() === name,
)?.initializer?.getText() ?? "";
const classToken = (node: ts.Node, name: string) => new RegExp(`(^|[^\\w-])${name}(?![\\w-])`).test(attribute(node, "className"));
const closestElement = (node: ts.Node) => {
  for (let parent = node.parent; parent; parent = parent.parent) if (ts.isJsxElement(parent)) return parent;
  return undefined;
};
const elements = (root: ts.Node) => descendants(root).filter(node => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node));
const button = (root: ts.Node, label: string) => elements(root).find(node => opening(node)?.tagName.getText() === "button" && (
  attribute(node, "aria-label").replace(/^["']|["']$/g, "") === label ||
  (ts.isJsxElement(node) && node.children.filter(ts.isJsxText).map(child => child.text.trim()).join(" ").trim() === label) ||
  descendants(node).some(child => ts.isStringLiteral(child) && child.text === label)
));
const blankValue = (node: ts.Node, name: string): unknown => {
  const prop = opening(node)?.attributes.properties.find((item): item is ts.JsxAttribute => ts.isJsxAttribute(item) && item.name.getText() === name);
  const evaluate = (expression?: ts.Node): unknown => {
    if (!expression) return undefined;
    if (ts.isJsxExpression(expression)) return evaluate(expression.expression);
    if (ts.isStringLiteral(expression)) return expression.text;
    if (ts.isNumericLiteral(expression)) return Number(expression.text);
    if (expression.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (expression.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (expression.getText() === "user.coverPhoto") return null;
    if (expression.getText() === "undefined") return undefined;
    if (ts.isPrefixUnaryExpression(expression) && expression.operator === ts.SyntaxKind.ExclamationToken) return !evaluate(expression.operand);
    if (ts.isConditionalExpression(expression)) return evaluate(evaluate(expression.condition) ? expression.whenTrue : expression.whenFalse);
    throw new Error(`Unsupported blank-cover expression: ${expression.getText()}`);
  };
  return prop?.initializer ? evaluate(prop.initializer) : prop ? true : undefined;
};
const contains = (parent: ts.Node, child: ts.Node) => parent.pos <= child.pos && parent.end >= child.end;
const ownedRender = (node: ts.Node) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
        /\bisOwnProfile\b/.test(parent.left.getText()) && contains(parent.right, node)) return true;
    if (ts.isConditionalExpression(parent) && /\bisOwnProfile\b/.test(parent.condition.getText()) && contains(parent.whenTrue, node)) return true;
  }
  return false;
};
const routine = (root: ts.Node, name: string) => {
  const declaration = descendants(root).find(node => ts.isVariableDeclaration(node) && node.name.getText() === name);
  expect(declaration, `Missing ${name} handler`).toBeDefined();
  return declaration!;
};
const cropBranch = (node: ts.Node, present: boolean) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (!ts.isIfStatement(parent)) continue;
    const condition = parent.expression.getText().replace(/\s/g, "");
    if (condition === "cropFile" && contains(present ? parent.thenStatement : parent.elseStatement ?? parent.expression, node)) return true;
    if (condition === "!cropFile" && contains(present ? parent.elseStatement ?? parent.expression : parent.thenStatement, node)) return true;
  }
  return false;
};
const cssDeclarations = (selectorClass: string) => {
  const values: Record<string, string> = {};
  postcss.parse(read("client/src/components/profile-community.css")).walkRules(rule => {
    if (!rule.selectors.some(selector => new RegExp(`\\.${selectorClass}(?![\\w-])\\s*$`).test(selector))) return;
    rule.walkDecls(declaration => { values[declaration.prop] = declaration.value; });
  });
  return values;
};

// Baselines captured before this cover amendment. Fixtures and these QA files are
// intentionally excluded: only the established production persistence is frozen.
const unchanged = {
  "server/db.ts": "cf10a8f3601319c0e4a11ff53969006081ad23ec014214afa702eeeb72837bc2",
  "drizzle/schema.ts": "d08f4a66c5fc79206e493be4e61c323fe44cb85cc91ef2b220ccdec56e6fff4b",
  "client/src/contexts/ThemeModeContext.tsx": "1f20e351a10eccf43acd8d47e949999bb3af080686e497c014186b4a38758b70",
};

// The latest request intentionally extracts the news parser and supplies its
// feed URL. Freeze every other router byte, including the profile mutation.
const normalizeNewsWiring = (source: string) => source
  .replace('import { parseRssItems } from "./newsFeed";\n', "")
  .replace(/\/\/ ─── Home News Feed Router[^\n]*\n[\s\S]*?(?=const newsFeedRouter)/, "// Home News Feed Router\n")
  .replace("perSource, source.feedUrl);", "perSource);");

describe("Profile short clear cover and preserved position amendments", () => {
  it("reuses the existing crop field without changing backend, schema or theme defaults", () => {
    for (const [file, baseline] of Object.entries(unchanged)) {
      expect(createHash("sha256").update(withoutPostPermalinkEdits(file, read(file))).digest("hex"), `${file} changed outside the cover UI scope`).toBe(baseline);
    }
    expect(createHash("sha256").update(normalizeNewsWiring(withoutPostPermalinkEdits("server/routers.ts", read("server/routers.ts")))).digest("hex"))
      .toBe("78d5ae6a15d3ce23784054fd448414aee54074ff8c67b65a188d72a766e1f30b");
    expect(read("drizzle/schema.ts")).toMatch(/coverCropY:\s*integer\("coverCropY"\)\.default\(50\)/);
    expect(read("server/routers.ts")).toMatch(/coverCropY:\s*z\.number\(\)\.int\(\)\.min\(0\)\.max\(100\)\.optional\(\)/);
  });

  it("keeps the cover stage separate from information and tools and persists image object-position", () => {
    const profile = parse("client/src/pages/Profile.tsx");
    const masthead = elements(profile).find(node => classToken(node, "ff-profile-masthead"));
    const cover = elements(profile).find(node => classToken(node, "ff-profile-cover"));
    const information = elements(profile).find(node => classToken(node, "ff-profile-information"));
    const tools = elements(profile).find(node => classToken(node, "ff-profile-cover-tools"));
    const image = elements(profile).find(node => classToken(node, "ff-profile-cover-image"));
    expect(masthead).toBeDefined();
    expect(attribute(masthead!, "className")).toContain("has-cover");
    expect(cover).toBeDefined();
    expect(tools).toBeDefined();
    expect(closestElement(cover!)).toBe(masthead);
    expect(closestElement(information!)).toBe(masthead);
    expect(contains(information!, tools!)).toBe(true);
    expect(contains(cover!, tools!)).toBe(false);
    expect(cover!.end).toBeLessThan(information!.pos);
    expect(opening(image!)?.tagName.getText()).toBe("img");
    expect(attribute(image!, "src")).toContain("user.coverPhoto");
    expect(attribute(image!, "style")).toMatch(/objectPosition:\s*`center \$\{savedCropY\}%`/);
    expect(routine(profile, "rawCropY").getText()).toMatch(/user\.coverCropY\s*\?\?/);
    expect(routine(profile, "savedCropY").getText()).toContain("rawCropY");
  });

  it("uses a short clear photo stage with an overlapping avatar and unclipped information", () => {
    const cover = cssDeclarations("ff-profile-cover");
    expect(cover.position).toBe("relative");
    expect(cover.inset).toBeUndefined();
    expect(cover.width).toBe("100%");
    expect(cover.height).toBe("180px"); // Last declaration is the mobile override.
    const css = read("client/src/components/profile-community.css");
    expect(css).toMatch(/ff-profile-masthead > \.ff-profile-cover\s*\{[^}]*height:\s*230px/);
    expect(css).not.toMatch(/ff-profile-cover::after/);
    expect(cssDeclarations("ff-profile-portrait")["margin-top"]).toContain("--ff-profile-avatar-overlap");
    const image = cssDeclarations("ff-profile-cover-image");
    expect(image["object-fit"]).toBe("cover");
    expect(image.width).toBe("100%");
    expect(image.height).toBe("100%");
    const masthead = cssDeclarations("ff-profile-masthead");
    expect(masthead.position).toBe("relative");
    expect(["hidden", "clip"]).toContain(cover.overflow);
    expect(["hidden", "clip"]).not.toContain(masthead.overflow);
    expect(masthead.isolation).toBe("isolate");
    // Clipping only the cover preserves foreground relationship menus.
    // Computed desktop/320/390 geometry, stacking and legibility are browser cases.
  });

  it("keeps a blank cover decorative and view/adjust/change actions distinct", () => {
    const profile = parse("client/src/pages/Profile.tsx");
    const blank = elements(profile).find(node => classToken(node, "ff-profile-cover-blank"));
    expect(blank).toBeDefined();
    expect(blankValue(blank!, "aria-hidden")).toBe(true);
    expect(blankValue(blank!, "role")).toBeUndefined();
    expect(blankValue(blank!, "tabIndex")).toBeUndefined();
    expect(blankValue(blank!, "onClick")).toBeUndefined();
    const view = button(profile, "Open cover photo viewer");
    const adjust = button(profile, "Adjust cover photo");
    expect(view).toBeDefined();
    expect(adjust).toBeDefined();
    expect(ownedRender(adjust!)).toBe(true);
    expect(ownedRender(view!)).toBe(false);
    const picker = elements(profile).filter(node => opening(node)?.tagName.getText() === "input" && attribute(node, "ref") === "{coverRef}");
    expect(picker).toHaveLength(1);
    expect(ownedRender(picker[0])).toBe(true);
    const change = elements(profile).find(node => opening(node)?.tagName.getText() === "button" && /Change Cover|Change cover photo/.test(node.getText()));
    expect(change).toBeDefined();
    expect(ownedRender(change!)).toBe(true);
  });

  it("opens existing-cover adjustment as an owner-only, fileless saved-position draft", () => {
    const profile = parse("client/src/pages/Profile.tsx");
    const adjust = button(profile, "Adjust cover photo")!;
    const handlerName = attribute(adjust, "onClick").replace(/^\{|\}$/g, "");
    const handler = /^[A-Za-z_$][\w$]*$/.test(handlerName) ? routine(profile, handlerName).getText() : handlerName;
    expect(handler).toMatch(/!isOwnProfile/);
    const clearsFile = /setCropFile\(null\)/.test(handler) ||
      (/discardCoverDraft\(\)/.test(handler) && /setCropFile\(null\)/.test(routine(profile, "discardCoverDraft").getText()));
    expect(clearsFile, "Adjustment must clear any selected-file draft").toBe(true);
    expect(handler).toMatch(/setCropSrc\([^)]*coverPhoto/);
    expect(handler).toMatch(/setCropPosition\([\s\S]*?(?:coverCropY|savedCropY)/);
    expect(handler).not.toMatch(/uploadCoverPhotoHistory|\.mutate(?:Async)?\(/);
  });

  it("saves existing-cover reposition through only the established coverCropY mutation", () => {
    const profile = parse("client/src/pages/Profile.tsx");
    const apply = routine(profile, "applyCoverCrop");
    expect(apply.getText()).toMatch(/!isOwnProfile/);
    const calls = descendants(apply).filter(ts.isCallExpression);
    const updates = calls.filter(call => call.expression.getText() === "updateProfile.mutateAsync");
    expect(updates).toHaveLength(1);
    const payload = updates[0].arguments[0];
    expect(ts.isObjectLiteralExpression(payload)).toBe(true);
    if (ts.isObjectLiteralExpression(payload)) {
      expect(payload.properties).toHaveLength(1);
      expect(payload.properties[0].getText()).toMatch(/^coverCropY:\s*Math\.round\(cropPosition\.y\)$/);
    }
    expect(cropBranch(updates[0], false), "Existing-cover update must be in the no-file branch").toBe(true);
    const uploads = calls.filter(call => call.expression.getText() === "uploadCoverPhotoHistory.mutateAsync");
    expect(uploads).toHaveLength(1);
    const noFileEarlyReturn = descendants(apply).filter(ts.isIfStatement).some(statement =>
      statement.expression.getText().replace(/\s/g, "") === "!cropFile" && contains(statement.thenStatement, updates[0]) &&
      descendants(statement.thenStatement).some(ts.isReturnStatement) && statement.end < uploads[0].pos,
    );
    expect(cropBranch(uploads[0], true) || noFileEarlyReturn, "Only selected files may enter the existing history upload").toBe(true);
    expect(uploads[0].arguments[0].getText()).toMatch(/mimeType:\s*cropFile\.type/);
    expect(uploads[0].arguments[0].getText()).toMatch(/cropY:\s*(?:Math\.round\()?cropPosition\.y/);
  });

  it("retains typed file, MIME and 10MB bounds before any upload draft", () => {
    const profile = parse("client/src/pages/Profile.tsx");
    expect(profile.getText()).toMatch(/useState<File\s*\|\s*null>\(null\)/);
    const upload = routine(profile, "handleCoverUpload").getText();
    expect(upload).toMatch(/React\.ChangeEvent<HTMLInputElement>/);
    expect(upload).toMatch(/!isOwnProfile/);
    expect(upload).toContain('file.type.startsWith("image/")');
    expect(upload).toMatch(/file\.size\s*>\s*10\s*\*\s*1024\s*\*\s*1024/);
    expect(upload).toContain("URL.createObjectURL(file)");
    expect(upload).toContain("setCropFile(file)");
    expect(upload).not.toMatch(/\.mutate(?:Async)?\(/);
    const discard = routine(profile, "discardCoverDraft").getText();
    expect(discard).toContain("setCropFile(null)");
    expect(discard).toContain("URL.revokeObjectURL");
    expect(discard).not.toMatch(/\.mutate(?:Async)?\(|localStorage\.setItem/);
  });

  it("passes a controlled owner-only editor and measured photo-stage ratio", () => {
    const profile = parse("client/src/pages/Profile.tsx");
    const editor = elements(profile).find(node => opening(node)?.tagName.getText() === "ProfileCoverEditor");
    expect(editor).toBeDefined();
    expect(ownedRender(editor!)).toBe(true);
    for (const prop of ["src", "positionY", "aspectRatio", "pending", "onPositionChange", "onSave", "onCancel"]) {
      expect(attribute(editor!, prop), `Missing controlled editor prop ${prop}`).not.toBe("");
    }
    expect(attribute(editor!, "src")).toContain("cropSrc");
    expect(attribute(editor!, "positionY")).toContain("cropPosition.y");
    expect(attribute(editor!, "onSave")).toContain("applyCoverCrop");
    expect(attribute(editor!, "onCancel")).toContain("discardCoverDraft");
    expect(profile.getText()).toMatch(/\.getBoundingClientRect\(\)/);
    expect(profile.getText()).toMatch(/\.width\s*\/\s*[\w.]+\.height/);
    expect(elements(profile).some(node => classToken(node, "ff-profile-cover") && attribute(node, "ref") !== "")).toBe(true);
    expect(elements(profile).some(node => classToken(node, "ff-profile-masthead") && attribute(node, "ref") !== "")).toBe(false);
  });

  it("provides an accessible Dialog with slider, presets and pointer capture", () => {
    const editor = read("client/src/components/ProfileCoverEditor.tsx");
    expect(editor).toMatch(/<Dialog\s+open(?:\s|=)/);
    expect(editor).toMatch(/<DialogTitle\b[^>]*>\s*Adjust cover photo\s*<\/DialogTitle>/);
    expect(editor).toContain('data-testid="profile-cover-preview"');
    expect(editor).toContain('alt="Cover preview"');
    expect(editor).toContain("Vertical photo position");
    expect(editor).toMatch(/type="range"|<Slider\b/);
    for (const label of ["Top", "Centre", "Bottom", "Cancel", "Save Cover"]) expect(editor).toContain(label);
    expect(editor).toContain("setPointerCapture");
    expect(editor).toContain("releasePointerCapture");
    expect(editor).toContain("onPointerDown");
    expect(editor).toContain("onPointerMove");
    expect(editor).toContain("onPointerUp");
    expect(editor).toContain("onPointerCancel");
    expect(editor).toMatch(/Math\.max\(0,\s*Math\.min\(100,/);
    expect(editor).toMatch(/aspectRatio/);
    expect(editor).not.toMatch(/trpc|fetch\(|localStorage|uploadCoverPhoto/);
  });

  it("blocks mid-save dismissal and disables draft controls without persistence on Cancel", () => {
    const editor = read("client/src/components/ProfileCoverEditor.tsx");
    expect(editor).toMatch(/onOpenChange=\{[\s\S]*?!pending[\s\S]*?onCancel/);
    expect(editor).toMatch(/disabled=\{pending\}/);
    const ast = parse("client/src/components/ProfileCoverEditor.tsx");
    for (const label of ["Cancel", "Save Cover"]) {
      const control = button(ast, label);
      expect(control, `Missing ${label} button`).toBeDefined();
      expect(attribute(control!, "disabled")).toContain("pending");
    }
    expect(attribute(button(ast, "Cancel")!, "onClick")).toContain("onCancel");
    expect(attribute(button(ast, "Save Cover")!, "onClick")).toContain("onSave");
  });
});

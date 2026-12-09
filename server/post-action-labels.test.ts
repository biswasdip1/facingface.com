import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import postcss, { type AtRule, type Root } from "postcss";
import selectorParser from "postcss-selector-parser";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const cardSource = read("client/src/components/PostCard.tsx");
const design = postcss.parse(read("client/src/components/community-design.css"));
const fix = postcss.parse(read("client/src/components/post-action-labels.css"));
const member = ':root[data-ff-experience="member"] .ff-post-actions';

// Render only the real reaction JSX and its local definitions, with inert
// auth/query/mutation dependencies. No application import, database, browser,
// production server, timers, or network is involved.
const ast = ts.createSourceFile("PostCard.tsx", cardSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const isolatedSource = ast.statements.filter(node =>
  (ts.isFunctionDeclaration(node) && ["ReactionIcon", "PostReactButton"].includes(node.name?.text ?? "")) ||
  (ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => declaration.name.getText(ast) === "REACTION_DEFS"))
).map(node => node.getText(ast)).join("\n");

function reactionMarkup(reaction: string | null) {
  const context = {
    React,
    useState: React.useState,
    useRef: React.useRef,
    useEffect: React.useEffect,
    useAuth: () => ({ user: { id: 1 } }),
    trpc: {
      useUtils: () => ({}),
      postReactions: {
        getCounts: { useQuery: () => ({ data: { myReaction: reaction } }) },
        set: { useMutation: () => ({ mutate: () => { throw new Error("SSR must not mutate reactions"); } }) },
      },
    },
    ChevronDown: (props: Record<string, unknown>) => React.createElement("svg", props),
  };
  const js = ts.transpileModule(`${isolatedSource}\nglobalThis.ReactionUnderTest = PostReactButton;`, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const component = runInNewContext(`${js}\nReactionUnderTest;`, context) as React.ComponentType<{ postId: number }>;
  return renderToStaticMarkup(React.createElement(component, { postId: 42 }));
}

function fixture(reaction: string | null = null, count = "12345", experience = "member") {
  return load(`<html data-ff-experience="${experience}"><body>
    <article class="post-card">
      <div class="ff-post-body">AReallyLongUnbrokenPostBodyMustStillWrap</div>
      <div class="ff-post-actions">
        <div class="ff-reaction-group">${reactionMarkup(reaction)}</div>
        <button aria-label="Show comments"><svg></svg><span class="ff-post-action-label">Reply</span><span class="count">${count}</span></button>
        <button aria-label="Reshare this post"><svg></svg><span class="ff-post-action-label">Reshare</span><span class="count">${count}</span></button>
        <button aria-label="Share or copy post link"><svg></svg><span class="ff-post-action-label">Share</span><span class="count">${count}</span></button>
        <button aria-label="Save post"><svg></svg><span class="ff-post-action-label">Save</span></button>
      </div>
      <div class="ff-reaction-picker"><button><span>Emoji</span><span>Seen, no comment</span></button></div>
      <div class="ff-post-actions readonly"><button>Sign in to react or comment</button></div>
      <button class="unrelated">An unrelated button</button>
    </article>
  </body></html>`);
}

type Fixture = ReturnType<typeof fixture>;
type Element = ReturnType<Fixture>[number];
const inherited = new Set(["white-space", "overflow-wrap", "word-break"]);
const initial: Record<string, string> = {
  "white-space": "normal", "overflow-wrap": "normal", "word-break": "normal",
  "display": "inline", "min-width": "auto", "flex-grow": "0", "flex-shrink": "1", "flex-basis": "auto", "flex-wrap": "nowrap",
};

// Small, explicit cascade model: real selector matching, specificity, source
// order, !important, media widths, inherited wrapping, and flex shorthand.
// This verifies CSS contracts, not browser pixel geometry or font metrics.
function specificity(selector: string) {
  let score = 0;
  selectorParser(selectors => selectors.walk(node => {
    if (node.type === "id") score += 1_000_000;
    else if (["class", "attribute", "pseudo"].includes(node.type)) score += 1_000;
    else if (node.type === "tag") score += 1;
  })).processSync(selector);
  return score;
}

function atWidth(rule: postcss.Rule, width: number) {
  for (let parent = rule.parent; parent && parent.type !== "root"; parent = parent.parent) {
    if (parent.type !== "atrule") continue;
    const atRule = parent as AtRule;
    if (atRule.name !== "media") throw new Error(`Unexpected at-rule: ${atRule.name}`);
    if (/prefers-reduced-motion/.test(atRule.params)) return false;
    const constraints = [...atRule.params.matchAll(/(min|max)-width:\s*(\d+)px/g)];
    if (!constraints.length) throw new Error(`Unsupported media query: ${atRule.params}`);
    if (constraints.some(([, kind, limit]) => kind === "min" ? width < Number(limit) : width > Number(limit))) return false;
  }
  return true;
}

function declarationValue(declaration: postcss.Declaration, property: string) {
  if (declaration.prop === property) return declaration.value;
  if (declaration.prop !== "flex" || !["flex-grow", "flex-shrink", "flex-basis"].includes(property)) return undefined;
  const parts = declaration.value.split(/\s+/);
  const values = parts.length === 1 ? [parts[0], "1", "0%"] : parts;
  return values[["flex-grow", "flex-shrink", "flex-basis"].indexOf(property)];
}

function value($: Fixture, element: Element, property: string, width: number, sheets: Root[] = [design, fix]): string | undefined {
  let winner: { value: string; important: boolean; specificity: number } | undefined;
  for (const sheet of sheets) sheet.walkRules(rule => {
    if (!atWidth(rule, width)) return;
    rule.walkDecls(declaration => {
      const candidate = declarationValue(declaration, property);
      if (candidate === undefined) return;
      for (const selector of rule.selectors) {
        if (!$(element).is(selector)) continue;
        const next = { value: candidate, important: !!declaration.important, specificity: specificity(selector) };
        if (!winner || (next.important && !winner.important) ||
          (next.important === winner.important && next.specificity >= winner.specificity)) winner = next;
      }
    });
  });
  if (winner) return winner.value;
  const parent = $(element).parent()[0];
  return inherited.has(property) && parent ? value($, parent, property, width, sheets) : initial[property];
}

const widths = [320, 359, 360, 375, 390, 414, 639, 640, 768, 1024];
const wrapping = ["white-space", "overflow-wrap", "word-break"];

describe("member post reaction label sizing (offline source/SSR/CSS contracts)", () => {
  it("leaves the complete existing PostCard source, handlers, and accessible controls unmodified", () => {
    expect(createHash("sha256").update(cardSource).digest("hex"))
      .toBe("fbee1093eda0264619a325b1bebe66e10bc7f795316663eea10eb967e460604e");
    const $ = fixture();
    expect($(".ff-post-reaction-main").attr("aria-label")).toBe("Like this post");
    expect($(".ff-post-reaction-main").attr("aria-pressed")).toBe("false");
    expect($(".ff-reaction-options").attr("type")).toBe("button");
    expect($(".ff-reaction-options").attr("aria-label")).toBe("Choose a reaction");
    expect($(".ff-reaction-options").attr("aria-expanded")).toBe("false");
    expect($(".ff-reaction-options").attr("aria-controls")).toBe("post-reactions-42");
    expect($(".ff-reaction-group > div > .ff-post-reaction-main > .ff-post-reaction-label")).toHaveLength(1);
    expect($(".ff-reaction-group > div > .ff-reaction-options")).toHaveLength(1);
  });

  it("reproduces the inherited wrap and zero-minimum mobile constraints before the fix", () => {
    const $ = fixture();
    const group = $(".ff-reaction-group")[0];
    const label = $(".ff-post-reaction-label")[0];
    expect(value($, label, "overflow-wrap", 375, [design])).toBe("anywhere");
    expect(value($, label, "white-space", 375, [design])).toBe("normal");
    expect(value($, group, "min-width", 375, [design])).toBe("0");
    expect(value($, group, "flex-basis", 375, [design])).toBe("3.75rem");
  });

  it.each([
    [null, "Like"], ["like", "Like"], ["love", "Love"], ["haha", "Haha"],
    ["wow", "Wow"], ["sad", "Sad"], ["angry", "Angry"], ["seen", "Seen"],
  ])("keeps reaction %s (%s) whole without suppressing its label on normal phones", (reaction, labelText) => {
    const $ = fixture(reaction);
    const main = $(".ff-post-reaction-main")[0];
    const label = $(".ff-post-reaction-label")[0];
    expect($(label).text()).toBe(labelText);
    for (const width of widths) {
      for (const element of [main, label]) {
        expect(wrapping.map(property => value($, element, property, width)))
          .toEqual(["nowrap", "normal", "normal"]);
        expect(value($, element, "flex-shrink", width)).toBe("0");
        expect(value($, element, "flex-basis", width)).toBe("auto");
      }
      expect(value($, label, "display", width)).toBe(width <= 359 ? "none" : "inline");
      if (reaction) expect($(main).attr("aria-pressed")).toBe("true");
      expect($(main).attr("aria-label")).toBeTruthy();
    }
  });

  it("reserves intrinsic room through both flex containers and for the separate chooser", () => {
    const $ = fixture("angry");
    for (const width of widths) {
      for (const selector of [".ff-reaction-group", ".ff-reaction-group > div", ".ff-post-reaction-main"]) {
        const element = $(selector)[0];
        expect(value($, element, "min-width", width)).toBe("min-content");
        expect(value($, element, "flex-basis", width)).toBe("auto");
        expect(value($, element, "flex-shrink", width)).toBe("0");
      }
      const chooser = $(".ff-reaction-options")[0];
      expect(value($, chooser, "min-width", width)).toBe("24px");
      expect(value($, chooser, "min-height", width)).toBe("42px");
      expect(value($, chooser, "flex-shrink", width)).toBe("0");
    }
  });

  it("keeps mobile line wrapping available and leaves action counts and unrelated text styles unchanged", () => {
    for (const count of ["0", "9", "12345", "9999999"]) {
      const $ = fixture(null, count);
      for (const width of widths) {
        expect(value($, $(".ff-post-actions")[0], "flex-wrap", width))
          .toBe(width <= 639 ? "wrap" : "nowrap");
        expect(value($, $(".ff-post-body")[0], "overflow-wrap", width)).toBe("anywhere");
        for (const element of $(".ff-post-body, .ff-post-actions > button, .count, .ff-post-action-label, .ff-reaction-picker *, .readonly *, .unrelated").toArray()) {
          for (const property of [...wrapping, "display", "min-width", "max-width", "flex-grow", "flex-shrink", "flex-basis", "flex-wrap"]) {
            expect(value($, element, property, width)).toBe(value($, element, property, width, [design]));
          }
        }
        if (width <= 639) {
          const sibling = $('.ff-post-actions > button[aria-label="Show comments"]')[0];
          expect(value($, sibling, "flex-basis", width)).toBe("2.75rem");
          expect(value($, $(".count")[0], "overflow-wrap", width)).toBe("anywhere");
          expect(value($, $(".count")[0], "max-width", width)).toBe("100%");
        }
      }
    }
  });

  it("contains only five member/action-scoped sizing rules, with no globals, hiding, clipping, or !important", () => {
    const allowedSelectors = new Set([
      `${member} > .ff-reaction-group`, `${member} > .ff-reaction-group > div`,
      `${member} .ff-post-reaction-main`, `${member} .ff-post-reaction-main > .ff-post-reaction-label`,
      `${member} .ff-reaction-options`,
    ]);
    const allowedProperties = new Set(["min-width", "flex", "flex-basis", "flex-shrink", ...wrapping]);
    let rules = 0;
    fix.walkAtRules(() => { throw new Error("No new global or breakpoint rules are needed"); });
    fix.walkRules(rule => {
      rules += 1;
      expect(allowedSelectors.has(rule.selector)).toBe(true);
      rule.walkDecls(declaration => {
        expect(allowedProperties.has(declaration.prop)).toBe(true);
        expect(!!declaration.important).toBe(false);
      });
    });
    expect(rules).toBe(5);
    const $ = fixture(null, "12345", "visitor");
    fix.walkRules(rule => expect($(rule.selector)).toHaveLength(0));
  });
});

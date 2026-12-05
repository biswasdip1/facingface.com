import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Source contracts only; computed/browser behavior is covered by qa/theme_checks.py.
// These checks neither import the backend nor connect to real account data.
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const memberBlock = (css: string, theme: string) => {
  const escaped = `:root[data-ff-experience="member"].theme-${theme}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `Missing member-scoped ${theme} amendment`).not.toBeNull();
  return match?.[1] ?? "";
};


describe("FacingFace theme amendments source contracts", () => {
  it("accepts the new red preference and layers amendments after the member design", () => {
    const provider = read("client/src/contexts/ThemeModeContext.tsx");
    const app = read("client/src/App.tsx");
    expect(provider).toMatch(/export type ThemeMode\s*=[^;]*"red"/);
    expect(provider).toMatch(/const ALL_THEMES[^=]*=\s*\[[\s\S]*?"red"[\s\S]*?\]/);
    expect(provider).toContain('localStorage.getItem("facingface-theme")');
    expect(provider).toContain('localStorage.setItem("facingface-theme", mode)');
    expect(provider).toContain('root.classList.remove(`theme-${t}`)');
    const design = app.indexOf('import "./components/community-design.css";');
    const amendments = app.indexOf('import "./components/community-themes.css";');
    expect(design).toBeGreaterThanOrEqual(0);
    expect(amendments).toBeGreaterThan(design);
  });

  it("keeps White genuinely white and Dark Blue in the midnight palette", () => {
    const css = read("client/src/components/community-themes.css");
    const white = memberBlock(css, "white");
    expect(white).toMatch(/--ff-canvas\s*:\s*#ffffff\s*;/i);
    expect(white).toMatch(/--ff-card\s*:\s*#ffffff\s*;/i);
    const dark = memberBlock(css, "darkblue");
    expect(dark).toMatch(/--ff-canvas\s*:\s*#0b1424\s*;/i);
    expect(dark).toMatch(/--ff-card\s*:\s*#14243a\s*;/i);
    expect(dark.toLowerCase()).not.toContain("#1976d2");
  });

  it("provides a gentle red member canvas, white reading cards and a decorative background asset", () => {
    const css = read("client/src/components/community-themes.css");
    const red = memberBlock(css, "red");
    expect(red).toMatch(/--ff-canvas\s*:\s*#fff3f4\s*;/i);
    expect(red).toMatch(/--ff-card\s*:\s*#ffffff\s*;/i);
    expect(red).toMatch(/--ff-brand\s*:\s*#c51c2c\s*;/i);
    const decoration = css.match(/:root\[data-ff-experience="member"\]\.theme-red\s+\.ff-mobile-page-content::before\s*\{([^}]*)\}/);
    expect(decoration, "Red decoration must remain member-scoped").not.toBeNull();
    expect(decoration?.[1]).toMatch(/url\(["']?\/theme-assets\/facingface-red-brand-reference\.png["']?\)/);
    expect(decoration?.[1]).toMatch(/pointer-events\s*:\s*none\s*;/);
  });

  it("prevents inherited dark-theme white text on Messenger's existing light panels", () => {
    // Messenger is host-routed (chat.*), not /messenger on the local sample harness.
    // No host mocking, active chats, preferences actions, or backend tests here.
    const chat = read("client/src/pages/Messenger.tsx");
    expect(chat).toContain("Your dedicated Messenger is ready.");
    expect(chat).toContain("No conversations yet");
    expect(chat).toMatch(/bg-white\/80[^"\n]*text-slate-950/);
    expect(chat).toMatch(/<aside[^\n]*bg-white\/95[^\n]*text-slate-950/);
  });
});

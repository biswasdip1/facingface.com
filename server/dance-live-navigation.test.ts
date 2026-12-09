import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import * as cheerio from "cheerio";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  user: { id: 7, name: "Navigation member", role: "user", avatar: null } as {
    id: number;
    name: string;
    role: string;
    avatar: null;
  } | null,
  location: "/",
  theme: "white",
  hidden: false,
  friends: 3,
  messages: 12,
  missedCalls: 4,
}));

vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: fixture.user, logout: vi.fn() }),
}));
vi.mock("@/contexts/ThemeModeContext", () => ({
  useThemeMode: () => ({ themeMode: fixture.theme, setThemeMode: vi.fn() }),
}));
vi.mock("@/contexts/MobileNavigationContext", () => ({
  useMobileNavigation: () => ({
    hidden: fixture.hidden,
    setNavigationPinned: vi.fn(),
  }),
}));
vi.mock("@/_core/nativeIntegration", () => ({
  isFreeNativeEdition: () => false,
}));
vi.mock("wouter", async () => {
  const { createElement } = await import("react");
  return {
    useLocation: () => [fixture.location, vi.fn()],
    Link: ({ children, ...props }: React.ComponentProps<"a">) =>
      createElement("a", props, children),
  };
});
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      dm: {
        unreadCount: { invalidate: vi.fn() },
        conversations: { invalidate: vi.fn() },
      },
    }),
    users: { search: { useQuery: () => ({ data: [] }) } },
    notifications: {
      unreadCount: { useQuery: () => ({ data: { count: 0 } }) },
    },
    friends: {
      pendingCount: { useQuery: () => ({ data: { count: fixture.friends } }) },
    },
    dm: {
      unreadCount: { useQuery: () => ({ data: { count: fixture.messages } }) },
    },
    support: { unreadCount: { useQuery: () => ({ data: { count: 0 } }) } },
    callHistory: {
      missedCount: {
        useQuery: () => ({ data: { count: fixture.missedCalls } }),
      },
    },
  },
}));

import NavBar from "../client/src/components/NavBar";
import MobileBottomNav from "../client/src/components/MobileBottomNav";
import DanceLiveIcon from "../client/src/components/danceLive/DanceLiveIcon";

// Render the real components; only external hooks/routing are isolated. Effects
// never run during SSR, and no browser, API transport or database is imported.
const render = (component: React.ComponentType) =>
  cheerio.load(renderToStaticMarkup(React.createElement(component)));

function expectDancerMask(
  element: cheerio.Cheerio<import("domhandler").AnyNode>,
) {
  const mask = element
    .find('[style*="dancer-icon.png"]')
    .addBack('[style*="dancer-icon.png"]');
  expect(mask).toHaveLength(1);
  const style = mask.attr("style") ?? "";
  expect(style).toMatch(/(?:^|;)background-color:currentColor(?:;|$)/);
  expect(style).toMatch(
    /(?:^|;)mask-image:url\([^)]*\/dance-live\/dancer-icon\.png[^)]*\)/,
  );
  expect(style).toMatch(
    /(?:^|;)-webkit-mask-image:url\([^)]*\/dance-live\/dancer-icon\.png[^)]*\)/,
  );
  expect(element.find("img, svg")).toHaveLength(0);
  expect(style).not.toMatch(
    /background(?:-color)?:(?:#fff(?:fff)?|white)(?:;|$)/i,
  );
}

beforeEach(() => {
  fixture.user = {
    id: 7,
    name: "Navigation member",
    role: "user",
    avatar: null,
  };
  fixture.location = "/";
  fixture.theme = "white";
  fixture.hidden = false;
  fixture.friends = 3;
  fixture.messages = 12;
  fixture.missedCalls = 4;
  // The node-only Vitest configuration uses classic JSX in application files.
  vi.stubGlobal("React", React);
  vi.stubGlobal("window", { location: { search: "" } });
});
afterEach(() => vi.unstubAllGlobals());

describe("Actual desktop Dance & Live navigation", () => {
  it("puts one D&L immediately after Home inside Main navigation, not before Search", () => {
    const $ = render(NavBar);
    const main = $('nav[aria-label="Main navigation"]');
    expect(main).toHaveLength(1);
    // Anchor roles only: brand/search links elsewhere and decorative SVGs must
    // not inflate the destination count or affect primary navigation ordering.
    const links = main.find("a[href]");
    expect(
      links
        .map((_, node) => $(node).attr("href"))
        .get()
        .slice(0, 2),
    ).toEqual(["/", "/dance-live"]);
    const dance = main.find('a[href="/dance-live"]');
    expect(dance).toHaveLength(1);
    expect(dance.attr("aria-label")).toBe("Dance & Live (D&L)");
    expect(dance.text()).toBe("D&L");
    expect($('header a[href="/dance-live"]')).toHaveLength(1);
    expect($('.ff-desktop-search a[href="/dance-live"]')).toHaveLength(0);
    const wrapper = dance.parent('span[data-header-route="/dance-live"]');
    expect(wrapper).toHaveLength(1);
    // Existing member-header CSS hides unlisted .ff-header-primary-item routes.
    expect(wrapper.attr("style")).toMatch(/(?:^|;)display:block(?:;|$)/);
    expectDancerMask(dance);
  });

  it("does not expose the signed-in D&L shortcut to guests", () => {
    fixture.user = null;
    const $ = render(NavBar);
    expect($('a[href="/dance-live"]')).toHaveLength(0);
  });

  it("retains Calls and its missed-call badge in the account menu", () => {
    const $ = render(NavBar);
    expect($('button[aria-controls="ff-desktop-account-menu"]')).toHaveLength(
      1,
    );
    // The closed flyout is intentionally absent from SSR. Check only this
    // integration boundary in source rather than manufacturing an open menu.
    const source = readFileSync(
      new URL("../client/src/components/NavBar.tsx", import.meta.url),
      "utf8",
    );
    expect(source).toMatch(/href:\s*["']\/calls["'],\s*label:\s*["']Calls["']/);
    const overflow =
      source.split('aria-label="More navigation"')[1]?.split("</div>")[0] ?? "";
    expect(overflow).toContain("navItems.filter");
    expect(overflow).toContain('!["Home", "Messages"].includes(label)');
    expect(overflow).toContain('label === "Calls" && missedCallCount > 0');
    expect(overflow).toContain('label === "Calls" ? missedCallCount');
    expect(overflow).toContain('className="ff-overflow-badge"');
  });
});

describe("Actual six-destination mobile dock", () => {
  it("orders Home, Friends, Messages, Saved, D&L, then original Reels, replacing Calls", () => {
    const $ = render(MobileBottomNav);
    const dock = $('nav[aria-label="Mobile navigation"]');
    expect(dock).toHaveLength(1);
    // Home deliberately remains a button for its scroll-to-top behavior; the
    // other five destinations are links. Count only direct navigation controls.
    const destinations = dock.children("a[href], button");
    expect(destinations).toHaveLength(6);
    expect(
      destinations
        .map((_, node) => $(node).find(".ff-dock-label").text())
        .get(),
    ).toEqual(["Home", "Friends", "Messages", "Saved", "D&L", "Reels"]);
    expect(dock.children("button").attr("aria-label")).toBe("Home");
    expect(
      dock
        .children("a[href]")
        .map((_, node) => $(node).attr("href"))
        .get(),
    ).toEqual(["/friends", "/messages", "/saved", "/dance-live", "/reels"]);
    expect(dock.children('a[href="/calls"]')).toHaveLength(0);
    const dance = dock.children('a[href="/dance-live"]');
    expect(dance.attr("aria-label")).toBe("Dance & Live (D&L)");
    expectDancerMask(dance);
    expect(
      dock.children('a[href="/reels"]').find("svg.lucide-clapperboard"),
    ).toHaveLength(1);
  });

  it.each([
    ["/dance-live", "/dance-live"],
    ["/dance-live/clip/24", "/dance-live"],
    ["/reels", "/reels"],
    ["/reels/24", "/reels"],
  ])("selects only the correct destination at %s", (location, href) => {
    fixture.location = location;
    const $ = render(MobileBottomNav);
    const active = $('nav[aria-label="Mobile navigation"]').children(
      '[aria-current="page"]',
    );
    expect(active).toHaveLength(1);
    expect(active.attr("href")).toBe(href);
    const desktop = render(NavBar);
    expect(
      desktop(`nav[aria-label="Main navigation"] a[href="${href}"]`).attr(
        "aria-current",
      ),
    ).toBe("page");
  });

  it("hides the dock for guests and open direct conversations, but not the message list", () => {
    fixture.user = null;
    expect(render(MobileBottomNav)("nav")).toHaveLength(0);
    fixture.user = {
      id: 7,
      name: "Navigation member",
      role: "user",
      avatar: null,
    };
    fixture.location = "/messages";
    vi.stubGlobal("window", { location: { search: "?conv=42" } });
    expect(render(MobileBottomNav)("nav")).toHaveLength(0);
    vi.stubGlobal("window", { location: { search: "" } });
    expect(
      render(MobileBottomNav)('nav[aria-label="Mobile navigation"]'),
    ).toHaveLength(1);
  });

  it("preserves friend/message badges without leaking the removed Calls badge onto D&L", () => {
    fixture.friends = 104;
    const $ = render(MobileBottomNav);
    const dock = $('nav[aria-label="Mobile navigation"]');
    const friends = dock.children('a[href="/friends"]');
    const messages = dock.children('a[href="/messages"]');
    expect(friends.attr("aria-label")).toBe("Friends, 104 pending requests");
    expect(friends.find(".ff-dock-badge").text()).toBe("99+");
    expect(messages.attr("aria-label")).toBe("Messages, 12 unread");
    expect(messages.find(".ff-dock-badge").text()).toBe("12");
    expect(
      dock
        .children('a[href="/dance-live"], a[href="/reels"]')
        .find(".ff-dock-badge"),
    ).toHaveLength(0);
    fixture.friends = 0;
    fixture.messages = 0;
    const empty = render(MobileBottomNav);
    expect(empty(".ff-dock-badge")).toHaveLength(0);
    expect(empty('a[href="/friends"]').attr("aria-label")).toBe("Friends");
    expect(empty('a[href="/messages"]').attr("aria-label")).toBe("Messages");
  });
});

describe("Shared theme-aware supplied dancer icon", () => {
  it("uses the dancer as a currentColor mask and accepts shared icon presentation props", () => {
    const $ = cheerio.load(
      renderToStaticMarkup(
        React.createElement(DanceLiveIcon, {
          size: 29,
          className: "navigation-test-dancer",
          strokeWidth: 2.2,
          color: "var(--its-text-primary)",
          style: { verticalAlign: "middle" },
        }),
      ),
    );
    const icon = $(".navigation-test-dancer");
    expect(icon).toHaveLength(1);
    expectDancerMask(icon);
    expect(icon.attr("style")).toContain("width:29px");
    expect(icon.attr("style")).toContain("height:29px");
    expect(icon.attr("style")).toContain("color:var(--its-text-primary)");
    expect(icon.attr("style")).toContain("vertical-align:middle");
  });

  it.each(["white", "lightblue", "beige", "lightdark", "darkblue", "red"])(
    "keeps the actual desktop and mobile dancer inheriting navigation color in %s theme",
    (theme) => {
      fixture.theme = theme;
      const desktop = render(NavBar);
      const mobile = render(MobileBottomNav);
      expectDancerMask(
        desktop('nav[aria-label="Main navigation"] a[href="/dance-live"]'),
      );
      expectDancerMask(
        mobile('nav[aria-label="Mobile navigation"] a[href="/dance-live"]'),
      );
    },
  );
});

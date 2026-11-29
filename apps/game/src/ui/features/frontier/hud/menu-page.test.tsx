import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const form = vi.hoisted(() => ({ layout: "phone" as "phone" | "desktop", tablet: false }));
vi.mock("@/hooks/helpers/use-compact-hud", async (original) => ({
  ...(await original<typeof import("@/hooks/helpers/use-compact-hud")>()),
  useHudLayout: () => form.layout,
  useHudTablet: () => form.tablet,
}));

import { EVENTS_WORDS } from "@/ui/design-system/kit/words";
import { phoneMenuProps, PhoneTabBar } from "./frontier-nav";
import { feedInBar, type HudNavForm } from "./hud-places";
import { MenuPage } from "./menu-page";

it("opens named menu actions independently of their badges, with their own semantic glyphs", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onToday = vi.fn(),
    onFeed = vi.fn(),
    onShop = vi.fn(),
    onSettings = vi.fn();
  try {
    await act(async () =>
      root.render(
        <MenuPage
          onFeed={onFeed}
          onShop={onShop}
          onToday={onToday}
          onSettings={onSettings}
          guide="https://docs.realms.party/frontier/"
          onExit={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    for (const [label, name, callback] of [
      ["Today", "calendar", onToday],
      ["Feed", "chronicles", onFeed],
      ["Shop", "shop", onShop],
      ["Settings", "settings", onSettings],
    ] as const) {
      const button = [...host.querySelectorAll<HTMLButtonElement>("nav button")].find(
        (b) => b.getAttribute("aria-label") === label,
      )!;
      expect(button).toBeTruthy();
      expect(button.querySelector("img")?.getAttribute("src")).toBe(`/icons/facets/128/${name}.webp`);
      await act(async () => button.click());
      expect(callback).toHaveBeenCalledTimes(1);
    }
    for (const gone of ["Production"])
      expect([...host.querySelectorAll("nav button")].some((button) => button.textContent?.includes(gone))).toBe(false);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it("opens the Guide, the game's guide on the docs site, in a new tab with the guide's mark", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <MenuPage
          onFeed={() => {}}
          onToday={() => {}}
          onSettings={() => {}}
          guide="https://docs.realms.party/frontier/"
          onExit={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    const link = [...host.querySelectorAll<HTMLAnchorElement>("nav a")].find((a) => a.textContent?.includes("Guide"))!;
    expect(link.href).toBe("https://docs.realms.party/frontier/");
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
    expect(link.textContent).toBe("Guide");
    expect(link.querySelector("img")?.getAttribute("src")).toBe("/icons/facets/128/guide.webp");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it("places Feed in bar XOR menu at every viewport form, keeping Feed reachable on tablet 820x1180", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const barLabels = () =>
    [...host.querySelectorAll('nav[aria-label="Places"] button')].map((button) => button.getAttribute("aria-label"));
  const menuLabels = () =>
    [...host.querySelectorAll("nav.menu-tiles button")].map((button) => button.getAttribute("aria-label"));
  const renderCompact = (key: string) =>
    act(async () =>
      root.render(
        <div key={key}>
          <PhoneTabBar surface={null} onSurface={() => {}} feedUnread={2} chatUnread={0} />
          <MenuPage
            onFeed={() => {}}
            onToday={() => {}}
            onSettings={() => {}}
            events={2}
            guide="https://docs.realms.party/frontier/"
            onExit={() => {}}
            onClose={() => {}}
          />
        </div>,
      ),
    );
  try {
    const cases: readonly { navForm: HudNavForm; layout: "phone" | "desktop"; tablet: boolean; inBar: boolean }[] = [
      { navForm: "phone", layout: "phone", tablet: false, inBar: false },
      { navForm: "tablet", layout: "phone", tablet: true, inBar: true },
      { navForm: "desktop", layout: "desktop", tablet: false, inBar: true },
    ];
    for (const entry of cases) {
      expect(feedInBar(entry.navForm)).toBe(entry.inBar);
      form.layout = entry.layout;
      form.tablet = entry.tablet;
      const menuProps = phoneMenuProps({ surface: "feed", onSurface: () => {}, feedUnread: 2, form: entry.navForm });
      expect(menuProps.open).toBe(!entry.inBar);
      expect(menuProps.dot !== undefined).toBe(!entry.inBar);
      if (entry.navForm !== "desktop") {
        await renderCompact(entry.navForm);
        const barHasFeed = barLabels().includes(EVENTS_WORDS.feed);
        const menuHasFeed = menuLabels().includes(EVENTS_WORDS.feed);
        expect(barHasFeed, `${entry.navForm} bar`).toBe(entry.inBar);
        expect(menuHasFeed, `${entry.navForm} menu`).toBe(!entry.inBar);
        expect(barHasFeed !== menuHasFeed, `${entry.navForm} XOR`).toBe(true);
      }
    }
  } finally {
    form.layout = "phone";
    form.tablet = false;
    await act(async () => root.unmount());
    host.remove();
  }
});

import { HOME_KINDS, homeIcon, wonderPainting, type HomeKind } from "@/ui/design-system/home-icons";
import { aspects } from "@bibliothecadao/types";
// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const profiles: Record<string, { name: string | null; portrait: string | null }> = {
  "0xabc": { name: "Aldric", portrait: "07" },
  "0x1234": { name: null, portrait: null },
};
// Identity has answered for both: the one rule names them.
vi.mock("@/hooks/use-player-profile", async () => {
  const { readKnownPlayerName } = await import("@/services/identity/player-profiles");
  return {
    usePlayerProfile: (account: string) => profiles[account] ?? { name: null, portrait: null },
    usePlayerName: (account: string) =>
      account === "0xdead"
        ? { state: "unavailable" as const, text: "—" }
        : readKnownPlayerName(account, profiles[account].name),
  };
});

import { OrderEmblem } from "@/ui/design-system/kit/order-emblem";
import { aspectVariables } from "@/tokens";
import { LordName, RealmBadge } from "./realm-marks";

const render = (node: ReactNode) => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return host;
};

describe("a lord and a realm's Order on the HUD", () => {
  it("names a lord by the claimed name, with their chosen portrait where there is room", () => {
    const host = render(<LordName account="0xabc" portrait />);
    expect(host.textContent).toBe("Aldric");
    expect(host.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Aldric");
    expect(host.querySelector("img")?.getAttribute("src")).toBe("/images/avatars/07.png");
  });

  it("names an unclaimed lord by the account's last four, muted, and the player's own row You", () => {
    const unclaimed = render(<LordName account="0x1234" />);
    expect(unclaimed.textContent).toMatch(/1234/);
    expect(unclaimed.querySelector(".text-hud-muted")).not.toBeNull();
    expect(unclaimed.querySelector("img")).toBeNull();
    expect(render(<LordName account="0xabc" you />).textContent).toBe("You");
  });

  it("colours a lord's name by their Aspect through aspectVariables for every catalog Aspect", () => {
    for (const { id } of aspects) {
      const host = render(<LordName account="0xabc" aspect={id} />);
      const node = host.querySelector<HTMLElement>(".ui-aspect-name")!;
      expect(node.textContent).toBe("Aldric");
      expect(node.getAttribute("data-aspect")).toBe(String(id));
      expect(node.style.getPropertyValue("--hud-aspect")).toBe(aspectVariables(id)["--hud-aspect"]);
    }
    const unavailable = render(<LordName account="0xdead" aspect={2} />);
    const placeholder = unavailable.querySelector<HTMLElement>(".ui-aspect-name")!;
    expect(placeholder.textContent).toBe("—");
    expect(placeholder.hasAttribute("data-aspect")).toBe(false);
    expect(placeholder.className).toContain("text-hud-muted");
  });

  it("shows a realm's rank by its castle, with its depth's painting as a badge, no numeral, and none before the first", () => {
    const deep = render(<RealmBadge level={1} depth={2} />);
    expect(deep.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("City · Hollow");
    expect(deep.querySelector('[data-icon="depth-2"]')).not.toBeNull();
    expect(deep.textContent).toBe("");
    const home = render(<RealmBadge level={0} depth={0} />);
    expect(home.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Settlement");
    expect(home.textContent).toBe("");
  });

  it("names the Order its painting shows", () => {
    const host = render(<OrderEmblem order={1} />);
    expect(host.querySelector("img")?.getAttribute("alt")).toBe("Order of Giants");
  });
});

it.each([0, 1, 2, 3])("shows each Aspect Wonder at level %s, including its depth", (level) => {
  for (const { id: aspect } of aspects) {
    const painting = wonderPainting(aspect);
    const badge = render(<RealmBadge level={level} depth={2} hasWonder painting={painting} />);
    expect(badge.querySelector(`img[src$="/${homeIcon(painting, level)}.webp"]`)).not.toBeNull();
    expect(badge.querySelector('[role="img"]')?.getAttribute("aria-label")).toContain("Wonder");
    expect(badge.querySelector('[data-icon="depth-2"]')).not.toBeNull();
  }
});

it("draws every home kind at every level with distinct paintings", () => {
  const kinds = Object.keys(HOME_KINDS) as HomeKind[];
  const drawn = kinds.flatMap((kind) => [0, 1, 2, 3].map((level) => homeIcon(kind, level)));
  expect(new Set(drawn).size).toBe(kinds.length * 4);
  expect(() => homeIcon("wonder-prowess", 4)).toThrow("Unknown realm level");
  expect(() => homeIcon("realm", 1.5)).toThrow("Unknown realm level");
});

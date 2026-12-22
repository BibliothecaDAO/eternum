import { useNoticeBandStore } from "@/hooks/store/use-notice-band-store";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { StructureType } from "@bibliothecadao/types";
import { configManager } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { GameProvider } from "@/hooks/context/game-context";
import { aspectVariables } from "@/tokens";

import { NewsHeadlineBanner } from "./news-headline-banner";
import { buildCaptureHeadline } from "./capture-headline";
import type { Headline } from "./headline-types";

/**
 * Identity's answer for the profiles asked, held until `answer` lets it through: a profile that answers late. An ask for
 * 0x5eed0789 fails (the network refuses it); 0x5eed0abc answers with no claimed name.
 */
const held: Array<() => void> = [];
const answer = () => held.splice(0).forEach((let_through) => let_through());
vi.stubGlobal(
  "fetch",
  (url: string) =>
    new Promise<Response>((resolve, reject) => {
      const accounts = new URL(url).searchParams.get("accounts")!.split(",");
      if (accounts.includes("0x5eed0789")) {
        held.push(() => reject(new TypeError("Failed to fetch")));
        return;
      }
      const names: Record<string, string | null> = {
        "0x5eed0154": "jeanchristophemehrcl",
        "0x5eed0292": "Maelis",
        "0x5eed0abc": null,
      };
      held.push(() =>
        resolve(
          Response.json({
            profiles: Object.fromEntries(
              accounts.map((account) => [account, { name: names[account], portrait: null }]),
            ),
          }),
        ),
      );
    }),
);

const show = async (headline: Headline, check: (line: string) => void) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const line = () => container.querySelector(".ui-banner__line")!;
  try {
    await act(async () => root.render(<NewsHeadlineBanner headline={headline} />));
    // Waiting on identity: a muted bar where the name goes, never the account's stand-in "Lord ####".
    expect(line().textContent).not.toMatch(/Lord/);
    expect(line().querySelector("[aria-busy]")).not.toBeNull();
    await act(async () => answer());
    await vi.waitFor(() => expect(line().querySelector("[aria-busy]")).toBeNull());
    check(line().textContent ?? "");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
};

it("names both sides of a capture once identity answers, and the neutral side at once", async () => {
  await show(
    buildCaptureHeadline({
      structureId: 5,
      isHyperstructure: false,
      structureName: "Stolsli",
      previousOwner: 0x5eed0292n,
      newOwner: 0x5eed0154n,
      site: null,
      viewer: null,
      at: 0,
    }),
    (line) =>
      expect(line).toBe("jeanchristophemehrcl took Stolsli from Maelis. Its armies and deliveries went with it."),
  );
});

const fell = (player: bigint): Headline => ({
  id: `realm-fall:${player}`,
  type: "realm-fall",
  icon: "realm-fall",
  title: "Xeswet has fallen",
  description: [{ player }, " took it."],
  timestamp: 0,
});

it("says a player's name is unavailable when identity's ask fails, never the stand-in (review P2)", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await show(fell(0x5eed0789n), (line) => {
    expect(line).toBe("— took it.");
    expect(line).not.toMatch(/Lord/);
  });
});

it("still names a player identity answered for with no claimed name by the unclaimed rule", async () => {
  await show(fell(0x5eed0abcn), (line) => expect(line).toMatch(/^Lord 0abc took it\.$/));
});

it("colours headline player names by their NativeFactStore Aspect", async () => {
  const store = new NativeFactStore();
  configManager.setActiveGame(1);
  store.applyFacts([
    {
      model: "Structure",
      key: "0x1:88",
      value: {
        game_id: 1,
        entity_id: 88,
        owner: "0x5eed0292",
        base: {
          troop_max_guard_count: 1,
          troop_max_explorer_count: 1,
          created_at: 1,
          category: StructureType.Realm,
          level: 0,
          starting_troops_granted: true,
        },
        resources_packed: "0",
        metadata: { realm_id: 88, order: 1, has_wonder: false, village_realm: 0, mine_kind: 0, deepest_depth: 0 },
      },
    },
    { model: "HomeAspect", key: "0x1:88", value: { game_id: 1, home: 88, aspect: 4 } },
  ] as never);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <GameProvider value={{ store } as never} account={{ address: "0x5eed0292" } as never}>
          <NewsHeadlineBanner headline={fell(0x5eed0292n)} />
        </GameProvider>,
      ),
    );
    await act(async () => answer());
    const name = () => container.querySelector<HTMLElement>(".ui-banner__line .ui-aspect-name");
    await vi.waitFor(() => expect(name()?.textContent).toBe("Maelis"));
    const node = name()!;
    expect(node.getAttribute("data-aspect")).toBe("4");
    expect(node.style.getPropertyValue("--hud-aspect")).toBe(aspectVariables(4)["--hud-aspect"]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("says where it ends on the page while it stands, and nothing once it is gone", async () => {
  const box = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockReturnValue({ height: 42, bottom: 138 } as DOMRect);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<NewsHeadlineBanner headline={null}>{null}</NewsHeadlineBanner>));
    expect(useNoticeBandStore.getState().foot).toBe(138);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    box.mockRestore();
  }
  expect(useNoticeBandStore.getState().foot).toBe(0);
});

import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { aspects, StructureType } from "@bibliothecadao/types";
import { configManager, unclaimedPlayerName } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { GameProvider } from "@/hooks/context/game-context";
import { usePlayerAspect } from "@/hooks/use-player-aspect";
import { ASPECT_HEX, aspectVariables } from "@/tokens";
import { boardEntryAspect } from "@/ui/features/frontier/board/season-pool";
import { installHudSheet } from "./hud-sheet-test-support";

const profiles = vi.hoisted(() => new Map<string, { name: string | null; portrait: string | null }>());
// Identity has answered for every account here: what each shows is known, and the one rule names it.
vi.mock("@/hooks/use-player-profile", async () => {
  const { readKnownPlayerName } = await import("@/services/identity/player-profiles");
  const profile = (account: string) => profiles.get(account) ?? { name: null, portrait: null };
  return {
    usePlayerProfile: (account: string | null) => ({ ...(account ? profile(account) : profile("")), known: true }),
    usePlayerName: (account: string | null) => (account ? readKnownPlayerName(account, profile(account).name) : null),
  };
});

import { PlayerName } from "./player-name";

const text = (markup: string) => new DOMParser().parseFromString(markup, "text/html").body.textContent ?? "";

describe("the one name rule", () => {
  it("names an unclaimed account Lord and its last four, padded and in either case", () => {
    expect(unclaimedPlayerName("0x03F2A9C1D")).toBe("Lord 9c1d");
    expect(unclaimedPlayerName("0x000000000000000000000000000000000000000000000000000000000000003f")).toBe("Lord 003f");
    expect(unclaimedPlayerName(0x3f2an)).toBe("Lord 3f2a");
  });

  it("draws a claimed name with no Aspect by the one no-Aspect name rule, as any other", () => {
    profiles.set("0xa1", { name: "Maelis", portrait: null });
    const markup = renderToStaticMarkup(<PlayerName account="0xa1" />);
    expect(text(markup)).toBe("Maelis");
    expect(markup).toContain('class="ui-aspect-name truncate"');
    expect(markup).not.toContain("data-aspect");
  });

  it("draws an unclaimed player as Lord and the last four by the no-Aspect name rule, never the address", () => {
    const markup = renderToStaticMarkup(<PlayerName account="0x3f2a9c1d" />);
    expect(text(markup)).toBe("Lord 9c1d");
    expect(markup).not.toContain("data-aspect");
    expect(markup).not.toContain("0x3f2a");
  });

  it("calls the player You on a list, with the portrait on the peach ring", () => {
    profiles.set("0xb2", { name: "Aldric", portrait: "03" });
    const markup = renderToStaticMarkup(<PlayerName account="0xb2" you portrait />);
    expect(text(markup)).toBe("You");
    expect(markup).toContain('src="/images/avatars/03.png"');
    expect(markup).toContain("border-kit-peach");
  });

  it("colours every catalog Aspect through ASPECT_HEX and aspectVariables on explicit props and live NativeFactStore", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    expect(boardEntryAspect([{ address: "0x0123", order: 1 }], "0x123")).toBe(1);
    expect(boardEntryAspect([{ address: "0x0123", order: 1 }], "0x999")).toBeNull();

    const sheet = installHudSheet();
    const css = sheet.textContent ?? "";
    const aspectNameRules = [...css.matchAll(/([^{}]*\.ui-aspect-name[^{}]*)\{([^}]*)\}/g)];
    expect(aspectNameRules.length).toBeGreaterThanOrEqual(2);
    for (const [, selectorBlock, declarations] of aspectNameRules) {
      if (!declarations!.includes("color:") || declarations!.includes("var(--hud-aspect)")) continue;
      for (const selector of selectorBlock!.split(",")) {
        if (selector.includes(".ui-aspect-name")) expect(selector).toContain(":not([data-aspect])");
      }
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      for (const { id } of aspects) {
        expect(ASPECT_HEX[id]).toMatch(/^#[0-9a-f]{6}$/);
        const account = `0xa${id}00`;
        profiles.set(account, { name: `Hero${id}`, portrait: null });
        act(() => root.render(<PlayerName account={account} aspect={id} />));
        const node = host.querySelector<HTMLElement>(".ui-aspect-name")!;
        expect(node.textContent).toBe(`Hero${id}`);
        expect(node.getAttribute("data-aspect")).toBe(String(id));
        expect(node.style.getPropertyValue("--hud-aspect")).toBe(aspectVariables(id)["--hud-aspect"]);
        expect(node.style.getPropertyValue("--app-aspect")).toBe(aspectVariables(id)["--app-aspect"]);
        expect(window.getComputedStyle(node).color).toBe("rgb(var(--hud-aspect))");
      }

      const store = new NativeFactStore();
      configManager.setActiveGame(1);
      store.applyFacts(
        aspects.flatMap(({ id }, index) => [
          {
            model: "Structure",
            key: `0x1:${20 + index}`,
            value: {
              game_id: 1,
              entity_id: 20 + index,
              owner: `0xb${id}00`,
              base: {
                troop_max_guard_count: 1,
                troop_max_explorer_count: 1,
                created_at: 1,
                category: StructureType.Realm,
                level: 0,
                starting_troops_granted: true,
              },
              resources_packed: "0",
              metadata: {
                realm_id: 20 + index,
                order: 1,
                has_wonder: false,
                village_realm: 0,
                mine_kind: 0,
                deepest_depth: 0,
              },
            },
          },
          { model: "HomeAspect", key: `0x1:${20 + index}`, value: { game_id: 1, home: 20 + index, aspect: id } },
        ]) as never,
      );
      for (const { id } of aspects) {
        profiles.set(`0xb${id}00`, { name: `Live${id}`, portrait: null });
      }
      let renders = 0;
      const TrackedName = ({ account }: { account: string }) => {
        usePlayerAspect(account);
        renders += 1;
        return <PlayerName account={account} />;
      };
      act(() =>
        root.render(
          <GameProvider value={{ store } as never} account={{ address: "0xb100" } as never}>
            {aspects.map(({ id }) => (
              <TrackedName key={id} account={`0xb${id}00`} />
            ))}
          </GameProvider>,
        ),
      );
      const nodes = [...host.querySelectorAll<HTMLElement>(".ui-aspect-name")];
      expect(nodes.map((node) => node.textContent)).toEqual(aspects.map(({ id }) => `Live${id}`));
      expect(nodes.map((node) => node.getAttribute("data-aspect"))).toEqual(aspects.map(({ id }) => String(id)));
      expect(nodes.map((node) => node.style.getPropertyValue("--hud-aspect"))).toEqual(
        aspects.map(({ id }) => aspectVariables(id)["--hud-aspect"]),
      );
      const rendersAfterMount = renders;
      act(() =>
        store.applyFacts([
          {
            model: "Structure",
            key: "0x1:20",
            value: {
              game_id: 1,
              entity_id: 20,
              owner: "0xb100",
              base: {
                troop_max_guard_count: 1,
                troop_max_explorer_count: 1,
                created_at: 1,
                category: StructureType.Realm,
                level: 0,
                starting_troops_granted: true,
              },
              resources_packed: "42",
              metadata: {
                realm_id: 20,
                order: 1,
                has_wonder: false,
                village_realm: 0,
                mine_kind: 0,
                deepest_depth: 0,
              },
            },
          },
        ] as never),
      );
      expect(renders).toBe(rendersAfterMount);
    } finally {
      act(() => root.unmount());
      host.remove();
      sheet.remove();
    }
  });
});

describe("the Ancient Seal mark", () => {
  it("follows a holder's name, from the host's word or the game's Seal rows", () => {
    profiles.set("0xa7", { name: "Sealed", portrait: null });
    profiles.set("0xa8", { name: "Plain", portrait: null });
    expect(renderToStaticMarkup(<PlayerName account="0xa7" sealed />)).toContain("data-seal-holder");
    expect(renderToStaticMarkup(<PlayerName account="0xa7" sealed={false} />)).not.toContain("data-seal-holder");

    const store = new NativeFactStore();
    configManager.setActiveGame(1);
    store.applyFacts([
      { model: "Seal", key: "1:0xa7", value: { game_id: 1, account: "0xa7", granted_at: 1 } },
    ] as never);
    const markup = renderToStaticMarkup(
      <GameProvider value={{ store } as never} account={{ address: "0xa7" } as never}>
        <PlayerName account="0xa7" />
        <PlayerName account="0xa8" />
      </GameProvider>,
    );
    expect(markup.split("data-seal-holder").length - 1).toBe(1);
  });
});

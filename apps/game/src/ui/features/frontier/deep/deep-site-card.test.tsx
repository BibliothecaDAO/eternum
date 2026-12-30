import { ratePeriod } from "./rate-period";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { hash } from "starknet";
import { deepSitesInLab } from "@/testing/frontier/deep-test-read";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { wire } from "@/testing/frontier/facts";
import { deepBattleTargetScenario } from "@/lab/game/battle-target-scenario";
import { deepTakeScenario } from "@/lab/game/deep-take-scenario";
import { deepScenario, HELD_SITE, siteId } from "@/lab/game/deep-scenario";
import { raceScenario } from "@/lab/game/race-scenario";
import { boonDayFacts } from "@/lab/game/boon-scenario";
import {
  configManager,
  emptyTransferLoadout,
  expeditionDayEndsAt,
  heldOaths,
  oathBit,
  readExpeditionRules,
  type ResourceManager,
  setBlockTimestampSource,
  troopTransferOutcome,
} from "@bibliothecadao/eternum";
import {
  aspectName,
  catalogAspectId,
  deepSites,
  formatDuration,
  RESOURCE_PRECISION,
  ResourcesIds,
  RESOURCE_PRECISION_BIGINT,
  TROOP_TYPES,
} from "@bibliothecadao/types";
import { readArmyMovementReadiness } from "@/ui/features/world/components/armies/army-movement-readiness";
import {
  deepArmyPoison,
  deepSiteFamily,
  nativeOathConstants as oaths,
  nativeRuleConstants,
} from "@bibliothecadao/eternum/game-client";
import { deepRingRates } from "../../../../../../../packages/core/src/test-support/deep-rules";
import { words } from "@/ui/design-system/kit/words";
import { oathName } from "../army/oath-details";
import { relicBoostCompactStat } from "../relics/relic-catalog";
import { readArmyTransferLoadout } from "../troop-transfer-review";
import { DeepSiteCard, useSelectedDeepSite } from "./deep-site-card";
import { resolveExplorerCombatTroops } from "@bibliothecadao/eternum/troop-stamina";

const { spatial } = vi.hoisted(() => ({
  spatial: { tile: null as { col: number; row: number; occupierId: number } | null },
}));
vi.mock("@/hooks/use-world-spatial-tiles", () => ({
  useWorldSpatialTiles: (hexes: { col: number; row: number }[]) => {
    const tile = spatial.tile;
    return tile && hexes.some(({ col, row }) => col === tile.col && row === tile.row) ? [tile] : [];
  },
}));

vi.mock("@/sync/active-game-client", async (original) => ({
  ...(await original<typeof import("@/sync/active-game-client")>()),
  requireActiveGameClient: () => ({
    waitForAction: () => Promise.resolve({ hash: "0x1", block: 9, status: "SUCCEEDED" }),
  }),
}));

afterEach(() => {
  spatial.tile = null;
  useUIStore.getState().selectOnMap(null);
  useAccountStore.setState({ account: null });
  setBlockTimestampSource(null);
  vi.restoreAllMocks();
});

const HELD = deepSites.find(({ key }) => key === HELD_SITE)!.id;

const draw = (now?: number, scenario = deepScenario(), shownId = siteId(HELD_SITE)) => {
  const { store } = scenario;
  const startsAt = now ?? scenario.startsAt;
  setBlockTimestampSource(() => startsAt);
  useBlockTimestampStore.setState({ currentBlockTimestamp: startsAt, currentDefaultTick: startsAt });
  useAccountStore.setState({ account: { address: scenario.player } as never });
  useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: null });
  const attack = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
  const guard = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
  const withdraw = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = (content?: ReactNode) =>
    act(() =>
      root.render(
        <GameProvider
          value={
            {
              store,
              systemCalls: {
                attack_explorer_vs_guard: attack,
                explorer_guard_swap: guard,
                guard_explorer_swap: withdraw,
              },
            } as never
          }
          account={{ address: scenario.player } as never}
        >
          {content ?? (
            <DeepSiteCard
              site={deepSitesInLab(store, startsAt, 1).find((site) => site.id === shownId)!}
              onClose={() => {}}
            />
          )}
          <DrawnSheet />
        </GameProvider>,
      ),
    );
  render();
  const button = (name: string) => buttonSeen(host, name);
  const seen = (mark: string) => {
    const found = host.querySelector(mark);
    return found ? seenText(found) : undefined;
  };
  const detailsOf = (mark: string) => host.querySelector(`${mark} [data-unit-details-popover]`)?.textContent;
  const lastButton = () => [...host.querySelectorAll<HTMLButtonElement>("button")].at(-1)!;
  const typeTransfer = (open: string, amount: number) => {
    act(() => button(open)!.click());
    const input = host.querySelector<HTMLInputElement>("[data-deep-transfer] input:not([type=range])")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(amount));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return input;
  };
  const transfer = async (open: string, amount: number) => {
    typeTransfer(open, amount);
    await act(async () => lastButton().click());
  };
  return {
    scenario,
    store,
    host,
    attack,
    guard,
    withdraw,
    button,
    seen,
    detailsOf,
    lastButton,
    typeTransfer,
    transfer,
    render,
    unmount: () => act(() => root.unmount()),
  };
};

const drawWithUnpaidTick = () => {
  const scenario = deepScenario();
  const { tick_config } = scenario.store.require("SliceRules", { game_id: 1 });
  return draw(scenario.startsAt + Number(tick_config.armies_tick_in_seconds), scenario);
};

describe("the Deep site's live native binding", () => {
  it("closes a guard transfer when the army no longer offers the order", () => {
    const hud = draw();
    try {
      hud.typeTransfer(words.deep.guardShort, 25);
      expect(hud.button(words.deep.guardAmount(25))).toBeDefined();
      act(() => useUIStore.getState().selectOnMap(null));
      expect(hud.host.querySelector("[data-deep-transfer]")).toBeNull();
    } finally {
      hud.unmount();
    }
  });

  it("keeps the selected card mounted while the next Deep day arrives before the clock", () => {
    const hud = draw();
    const originalUrl = window.location.href;
    const SelectedCard = () => {
      const site = useSelectedDeepSite();
      return site ? <DeepSiteCard site={site} onClose={() => {}} /> : null;
    };
    try {
      const { startsAt } = hud.scenario;
      const calendar = readExpeditionRules(hud.store, 1)!;
      const dayTurn = expeditionDayEndsAt(calendar, startsAt);
      const site = deepSitesInLab(hud.store, startsAt, 1).find(({ kind }) => kind === HELD)!;
      const tile = { col: site.position.x, row: site.position.y };
      spatial.tile = { ...tile, occupierId: Number(site.id) };
      window.history.replaceState(null, "", "/map");
      act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile }));
      hud.render(<SelectedCard />);
      const sheet = () => hud.seen("[data-kit-sheet]");
      expect(sheet()).toContain(words.deep.guardShort);
      expect(seenText(hud.host)).toContain(words.deep.tag.ring(site.ring));
      expect(seenText(hud.host)).toContain(words.deep.siteAdvice);
      const amount = hud.typeTransfer(words.deep.guardShort, 25);
      expect(seenText(hud.host)).not.toContain(words.deep.siteAdvice);
      expect(amount.value).toBe("25");
      expect(hud.button(words.deep.guardAmount(25))).toBeDefined();

      act(() =>
        hud.store.applyFacts([
          {
            model: "DeepDay",
            key: "0xdee11",
            value: wire({ game_id: 1, day: BigInt(site.day + 1), size: 1, points: [1, 2, 3, 0] }),
          },
        ]),
      );
      expect(sheet()).toContain(words.deep.syncing);
      for (const order of [words.deep.attack, words.deep.take, words.deep.guardShort, words.deep.withdraw, words.move])
        expect(hud.button(order)).toBeUndefined();
      expect(hud.host.querySelector("[data-deep-transfer] input")).toBeNull();

      act(() => {
        setBlockTimestampSource(() => dayTurn);
        useBlockTimestampStore.setState({ currentBlockTimestamp: dayTurn, currentDefaultTick: dayTurn });
      });
      expect(sheet()).toContain(words.deep.settling);

      act(() => {
        setBlockTimestampSource(() => calendar.endAt);
        useBlockTimestampStore.setState({ currentBlockTimestamp: calendar.endAt, currentDefaultTick: calendar.endAt });
      });
      expect(sheet()).toBeDefined();
    } finally {
      hud.unmount();
      window.history.replaceState(null, "", originalUrl);
    }
  });

  it("keeps a closed card from reopening with the previous holder while the Deep syncs", () => {
    const hud = draw();
    const originalUrl = window.location.href;
    const SelectedCard = () => {
      const site = useSelectedDeepSite();
      return site ? <DeepSiteCard site={site} onClose={() => {}} /> : null;
    };
    try {
      const site = deepSitesInLab(hud.store, hud.scenario.startsAt, 1).find(({ kind }) => kind === HELD)!;
      const tile = { col: site.position.x, row: site.position.y };
      const selectSite = () => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile });
      spatial.tile = { ...tile, occupierId: Number(site.id) };
      window.history.replaceState(null, "", "/map");
      act(selectSite);
      hud.render(<SelectedCard />);
      expect(hud.host.querySelector("[data-deep-holder]")?.textContent).toContain(
        aspectName(catalogAspectId(site.aspect)),
      );

      act(() => useUIStore.getState().selectOnMap(null));
      expect(hud.host.querySelector("[data-kit-sheet]")).toBeNull();

      const row = hud.store.require("DeepSite", { game_id: 1, entity_id: site.id });
      act(() =>
        hud.store.applyFacts([
          { model: "DeepSite", key: hud.store.wireKeyOf("DeepSite", row)!, value: { ...row, aspect: 2 } },
          {
            model: "DeepDay",
            key: "0xdee11",
            value: wire({ game_id: 1, day: BigInt(site.day + 1), size: 1, points: [1, 2, 3, 0] }),
          },
        ]),
      );
      act(selectSite);
      expect(hud.host.querySelector("[data-kit-sheet]")).toBeNull();
    } finally {
      hud.unmount();
      window.history.replaceState(null, "", originalUrl);
    }
  });

  it("reads every site's tick payment and Altar minutes from its current rules and facts", () => {
    const scenario = raceScenario();
    scenario.store.applyFacts(boonDayFacts(scenario.store, 1, 0, {}) as never);
    const hud = draw(undefined, scenario);
    try {
      const rules = hud.store.require("DeepRules", { game_id: 1 });
      const outer = hud.store.require("DeepRing", { game_id: 1, size: 1, ring: 2 });
      const tick = hud.store.require("SliceRules", { game_id: 1 }).tick_config.armies_tick_in_seconds;
      const perTick = (amount: bigint) => Number(amount / RESOURCE_PRECISION_BIGINT);
      const rate = (kind: string) => hud.seen(`[data-rate='${kind}']`)?.match(/^\+[\d,]+/)?.[0];
      const sites = deepSitesInLab(hud.store, scenario.startsAt, 1);
      act(() => useUIStore.getState().selectOnMap(null));
      for (const site of sites) {
        hud.render(<DeepSiteCard site={site} onClose={() => {}} />);
        expect(hud.host.querySelector("[data-deep-pay]")?.textContent).toContain(
          words.deep.perTick(ratePeriod(Number(tick))),
        );
        const building = site.ring === 0 ? rules.building_pay.center : rules.building_pay.ring;
        const { pay } = deepRingRates(1, site.ring);
        if (site.kind === nativeRuleConstants.DEEP_MINE) expect(rate("labor")).toBe(`+${perTick(BigInt(pay))}`);
        else if (site.kind === nativeRuleConstants.DEEP_CORE) expect(rate("essence")).toBe(`+${perTick(BigInt(pay))}`);
        if (site.kind === nativeRuleConstants.DEEP_FOUNDATION) expect(rate("height")).toBe(`+${building}`);
        if (deepSiteFamily(site.kind) === "altar")
          expect(hud.host.querySelector("[data-rate='bar']")?.textContent).toContain(
            words.deep.bar(900, rules.altar_threshold),
          );
      }
      hud.render(
        <DeepSiteCard site={sites.find((site) => site.kind === nativeRuleConstants.DEEP_MINE)!} onClose={() => {}} />,
      );
      act(() =>
        hud.store.applyFacts([
          {
            model: "DeepRing",
            key: hud.store.wireKeyOf("DeepRing", outer)!,
            value: { ...outer, pay: 600n * RESOURCE_PRECISION_BIGINT },
          },
        ]),
      );
      hud.render(
        <DeepSiteCard
          site={
            deepSitesInLab(hud.store, scenario.startsAt, 1).find((site) => site.kind === nativeRuleConstants.DEEP_MINE)!
          }
          onClose={() => {}}
        />,
      );
      expect(hud.seen("[data-rate='labor']")).toMatch(/^\+600(?!\d)/);
    } finally {
      hud.unmount();
    }
  });

  it("counts a held site's guards on its card, and gives a watcher no side and no order", () => {
    const playing = draw();
    const site = deepSitesInLab(playing.store, playing.scenario.startsAt, 1).find(({ kind }) => kind === HELD)!;
    const guardsOn = (card: typeof playing) =>
      card.host.querySelector("[data-deep-guards-on]")?.getAttribute("data-deep-guards-on");
    expect(guardsOn(playing)).toBe(String(site.garrisons.length));
    expect(playing.button(words.deep.guardShort)).toBeDefined();
    playing.unmount();
    useUIStore.setState({ isSpectating: true });
    const watching = draw();
    try {
      expect(guardsOn(watching)).toBe(String(site.garrisons.length));
      expect(watching.host.querySelector("[data-deep-side]")?.getAttribute("data-deep-side")).toBe("held");
      expect(watching.button(words.deep.guardShort)).toBeUndefined();
      expect(watching.host.textContent).not.toContain(words.deep.noAdjacent);
    } finally {
      watching.unmount();
      useUIStore.setState({ isSpectating: false });
    }
  });

  it("reports settling and withholds orders while a grown day rolls", () => {
    const scenario = deepScenario("settling");
    const [{ structure_id: heldId }] = [...scenario.store.inGame("GarrisonSlot", 1)];
    const hud = draw(undefined, scenario, heldId);
    try {
      const site = deepSitesInLab(hud.store, scenario.startsAt, 1).find(({ id }) => id === heldId)!;
      hud.render(<DeepSiteCard site={site} onClose={() => {}} />);
      expect(hud.host.textContent).toContain(words.deep.settling);
      expect(hud.host.querySelectorAll("button:not([aria-label])")).toHaveLength(0);
    } finally {
      hud.unmount();
    }
  });

  it("shows an own held site's guards, clears to undefended 0/4 with Add guard, and stays own without a selected army", () => {
    const hud = draw();
    try {
      const site = deepSitesInLab(hud.store, hud.scenario.startsAt, 1).find((candidate) => candidate.kind === HELD)!;
      const aspect = aspectName(catalogAspectId(site.aspect));
      expect(seenText(hud.host)).toContain(words.deep.tag.ring(site.ring));
      expect(seenText(hud.host)).toContain(words.deep.siteAdvice);
      expect(hud.host.querySelector("[data-deep-holder]")?.getAttribute("data-side")).toBe("own");
      expect(hud.host.querySelector("[data-deep-holder]")?.textContent).toContain(aspect);
      expect(hud.button(words.deep.attack)).toBeUndefined();
      expect(hud.host.querySelector("[data-fight-side]")).toBeNull();
      expect(hud.button(words.deep.guardShort)).toBeDefined();
      expect(hud.button(words.deep.withdraw)).toBeUndefined();
      expect(hud.host.querySelectorAll("[data-guard-slot]")).toHaveLength(1);
      expect(hud.host.querySelectorAll("[data-deep-guards] [data-deep-tile]")).toHaveLength(4);
      act(() =>
        hud.store.applyFacts(
          site.garrisons.map(({ slot }) => ({
            model: "GarrisonSlot" as const,
            key: hud.store.wireKeyOf("GarrisonSlot", { game_id: 1, structure_id: site.id, slot })!,
            value: null,
          })),
        ),
      );
      hud.render();
      expect(hud.host.querySelector("[data-deep-holder]")?.getAttribute("data-side")).toBe("own");
      expect(hud.host.querySelectorAll("[data-guard-slot]")).toHaveLength(0);
      expect(hud.host.querySelectorAll('[data-empty="add"]')).toHaveLength(1);
      expect(hud.host.querySelector("[data-deep-undefended]")?.textContent).toBe(words.deep.undefendedLine);
      expect(hud.button(words.deep.addGuard)).toBeDefined();
      act(() => useUIStore.getState().selectOnMap(null));
      expect(hud.host.querySelector("[data-deep-holder]")?.getAttribute("data-side")).toBe("own");
      expect(seenText(hud.host)).toContain(words.deep.noAdjacent);
    } finally {
      hud.unmount();
    }
  });

  it("guards and withdraws through Transfer on a ready day with an unpaid tick", async () => {
    const hud = drawWithUnpaidTick();
    const site = () =>
      deepSitesInLab(hud.store, hud.scenario.startsAt, 1).find((candidate) => candidate.kind === HELD)!;
    const loss = site().rates.poison;
    const guardCount = Number(loss / RESOURCE_PRECISION_BIGINT) + 100;
    try {
      const slot = nativeRuleConstants.DEEP_GUARD_SLOTS - 1;
      expect(hud.button(words.deep.guardShort)?.disabled).toBe(false);
      await hud.transfer(words.deep.guardShort, guardCount);
      expect(hud.guard).toHaveBeenCalledWith(
        expect.objectContaining({
          from_explorer_id: 201,
          to_structure_id: Number(site().id),
          to_guard_slot: slot,
          count: guardCount * RESOURCE_PRECISION,
        }),
      );
      const army = hud.store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
      const existing = site().garrisons[0]!;
      act(() =>
        hud.store.applyFacts([
          {
            model: "ExplorerTroops",
            key: hud.store.wireKeyOf("ExplorerTroops", army)!,
            value: {
              ...army,
              troops: { ...army.troops, count: army.troops.count - BigInt(guardCount) * RESOURCE_PRECISION_BIGINT },
            },
          },
          {
            model: "GarrisonSlot",
            key: "0xaaaa",
            value: { game_id: 1, structure_id: site().id, slot, home: army.owner },
          },
          {
            model: "Guard",
            key: "0xaaab",
            value: {
              game_id: 1,
              structure_id: site().id,
              slot,
              destroyed_tick: 0,
              oaths: 0,
              troops: { ...existing.troops, count: BigInt(guardCount) * RESOURCE_PRECISION_BIGINT },
            },
          },
        ]),
      );
      hud.render();
      expect(hud.button(words.deep.reinforceShort)?.disabled).toBe(false);
      expect(hud.host.querySelectorAll('[data-empty="disabled"]')).toHaveLength(2);
      expect(hud.button(words.deep.withdraw)?.disabled).toBe(false);
      await hud.transfer(words.deep.withdraw, 50);
      expect(hud.withdraw).toHaveBeenCalledWith(
        expect.objectContaining({
          from_structure_id: Number(site().id),
          from_guard_slot: slot,
          to_explorer_id: 201,
          count: 50 * RESOURCE_PRECISION,
        }),
      );
    } finally {
      hud.unmount();
    }
  });

  it("offers a newcomer the first free place in fight order after the guards, past a hole a fallen guard left, and moves no guard when one enters", () => {
    const hud = draw();
    try {
      const site = () =>
        deepSitesInLab(hud.store, hud.scenario.startsAt, 1).find((candidate) => candidate.kind === HELD)!;
      const ally = site().garrisons[0]!;
      const guard = hud.store.require("Guard", { game_id: 1, structure_id: site().id, slot: ally.slot });
      const seat = (slot: number, key: string) => [
        {
          model: "GarrisonSlot" as const,
          key: `${key}a`,
          value: { game_id: 1, structure_id: site().id, slot, home: ally.home },
        },
        { model: "Guard" as const, key: `${key}b`, value: { ...guard, slot } },
      ];
      const row = () =>
        [...hud.host.querySelectorAll("[data-deep-guards] [data-guard-slot], [data-deep-guards] [data-empty]")].map(
          (tile) => tile.getAttribute("data-guard-slot") ?? tile.getAttribute("data-empty"),
        );
      const first = () => hud.host.querySelector("[data-first]")?.getAttribute("data-guard-slot");
      act(() =>
        hud.store.applyFacts([
          {
            model: "GarrisonSlot",
            key: hud.store.wireKeyOf("GarrisonSlot", { game_id: 1, structure_id: site().id, slot: ally.slot })!,
            value: null,
          },
          ...seat(0, "0xd0"),
          ...seat(2, "0xd2"),
        ]),
      );
      hud.render();
      expect([row(), first()]).toEqual([["2", "0", "add", "empty"], "2"]);
      act(() => hud.store.applyFacts(seat(3, "0xd3")));
      hud.render();
      expect([row(), first()]).toEqual([["3", "2", "0", "add"], "3"]);
    } finally {
      hud.unmount();
    }
  });

  it("takes an empty site alone by default, and with the box ticked guards it with the whole army and its Oaths", async () => {
    const hud = draw(undefined, deepTakeScenario());
    const now = hud.scenario.startsAt;
    const box = () => hud.host.querySelector<HTMLButtonElement>('[data-guard-survivors] [role="checkbox"]')!;
    expect(box().getAttribute("aria-checked")).toBe("false");
    expect(hud.host.querySelector("[data-take-guard-loadout]")).toBeNull();

    act(() => box().click());
    const progress = hud.store.require("ArmyProgress", { game_id: 1, explorer_id: 201n });
    expect(hud.host.querySelector('[data-take-guard-loadout] [data-transfer-loadout="enters"]')?.textContent).toBe(
      words.deep.enters + words.transferTroops.oaths(heldOaths(progress.oaths).map(oathName).join(", ")),
    );

    const troops = hud.store.require("ExplorerTroops", { game_id: 1, explorer_id: 201n }).troops.count;
    hud.attack.mockImplementation(async ({ explorer_id, structure_id }) => {
      const fields = { attacker_id: String(explorer_id), defender_id: String(structure_id) };
      hud.store.applyFacts(hud.scenario.answer({ kind: "BattleGuard", fields, span: [] }, hud.store, now) as never);
      return { transaction_hash: "0x1" };
    });
    await act(async () => hud.button(words.deep.take)!.click());
    const count = Number(troops) / RESOURCE_PRECISION;
    const army = { kind: "army" as const, count, ...readArmyTransferLoadout(hud.store, 1, 201, now)! };
    const { expectation } = troopTransferOutcome(
      army,
      { kind: "deep-slot", count: 0, loadout: emptyTransferLoadout },
      count,
    );
    expect(hud.attack).toHaveBeenCalledOnce();
    expect(hud.guard).toHaveBeenCalledOnce();
    const sent = hud.guard.mock.calls[0]![0];
    expect([Number(sent.count), sent.expected_source_ends, sent.expected_target_empty, sent.expected_loadout]).toEqual([
      Number(troops),
      true,
      true,
      expectation.expected_loadout,
    ]);
    expect(expectation.expected_loadout).not.toBe("0");
    hud.unmount();
  });

  it("attacks a rival slot through the guard attack provider on a ready day with an unpaid tick", async () => {
    const hud = drawWithUnpaidTick();
    try {
      const held = deepSitesInLab(hud.store, hud.scenario.startsAt, 1).find((site) => site.kind === HELD)!;
      const row = hud.store.require("DeepSite", { game_id: 1, entity_id: held.id });
      const structure = hud.store.require("Structure", { game_id: 1, entity_id: held.id });
      act(() =>
        hud.store.applyFacts([
          { model: "DeepSite", key: hud.store.wireKeyOf("DeepSite", row)!, value: { ...row, aspect: 2 } },
          {
            model: "Structure",
            key: hud.store.wireKeyOf("Structure", structure)!,
            value: { ...structure, owner: 0x333n },
          },
        ]),
      );
      hud.render();
      expect(hud.button(words.deep.attack)?.disabled).toBe(false);
      let answer = (_sent: { transaction_hash: string }) => {};
      hud.attack.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      await act(async () => hud.button(words.deep.attack)!.click());
      expect(hud.lastButton().textContent).toBe(words.attacking);
      await act(async () => answer({ transaction_hash: "0x1" }));
      const mine = deepSitesInLab(hud.store, hud.scenario.startsAt, 1).find((site) => site.kind === HELD)!;
      expect(hud.attack).toHaveBeenCalledTimes(1);
      expect(hud.attack).toHaveBeenCalledWith(
        expect.objectContaining({ explorer_id: 201, structure_id: Number(mine.id) }),
      );
    } finally {
      hud.unmount();
    }
  });
});

it("counts only actual army-tick boundaries before a day ending between ticks", () => {
  const hud = draw(361);
  try {
    const game = hud.store.require("GameRegistry", { game_id: 1 });
    const interval = Number(hud.store.require("SliceRules", { game_id: 1 }).tick_config.armies_tick_in_seconds);
    const end = (Math.floor(361 / interval) + 3) * interval + Math.floor(interval / 2);
    act(() =>
      hud.store.applyFacts([
        {
          model: "GameRegistry",
          key: hud.store.wireKeyOf("GameRegistry", { game_id: 1 })!,
          value: { ...game, end_at: BigInt(end), scheduled_end_at: BigInt(end) },
        },
      ]),
    );
    hud.render();
    const popoverText = hud.detailsOf("[data-guard-slot]") ?? "";
    expect(popoverText).toContain(formatDuration(end - 361));
    expect(popoverText).not.toContain(formatDuration(end + interval - 361));
  } finally {
    hud.unmount();
  }
});

it("forecasts garrison troops and poison from the slot's Oaths rather than the selected army's", () => {
  const hud = drawWithUnpaidTick();
  try {
    const interval = Number(hud.store.require("SliceRules", { game_id: 1 }).tick_config.armies_tick_in_seconds);
    const now = hud.scenario.startsAt + interval;
    const held = () => deepSitesInLab(hud.store, now, 1).find((site) => site.kind === HELD)!;
    const drain = () => hud.seen("[data-guard-slot] [data-slot-drain]");
    const base = Number(held().rates.poison / RESOURCE_PRECISION_BIGINT);
    const expected = words.deep.slotDrain(base, ratePeriod(interval));
    hud.render(<DeepSiteCard site={held()} onClose={() => {}} />);
    expect(drain()).toBe(expected);
    const key = { game_id: 1, explorer_id: 201 };
    const progress = hud.store.require("ArmyProgress", key);
    act(() =>
      hud.store.applyFacts([
        {
          model: "ArmyProgress",
          key: hud.store.wireKeyOf("ArmyProgress", key)!,
          value: { ...progress, oaths: oathBit(oaths.VITRIOL) },
        },
      ]),
    );
    hud.render(<DeepSiteCard site={held()} onClose={() => {}} />);
    expect(drain()).toBe(expected);
    const before = held().garrisons[0]!;
    const guardKey = { game_id: 1, structure_id: held().id, slot: before.slot };
    const guard = hud.store.require("Guard", guardKey);
    act(() =>
      hud.store.applyFacts([
        {
          model: "Guard",
          key: hud.store.wireKeyOf("Guard", guardKey)!,
          value: { ...guard, oaths: oathBit(oaths.VITRIOL) },
        },
      ]),
    );
    hud.render(<DeepSiteCard site={held()} onClose={() => {}} />);
    const saved = Math.min(base, oaths.VITRIOL_TROOPS_PER_TICK);
    expect(held().garrisons[0]?.troops.count).toBe(before.troops.count + BigInt(saved) * RESOURCE_PRECISION_BIGINT);
    expect(drain()).toBe(words.deep.slotDrain(base - saved, ratePeriod(interval)));
  } finally {
    hud.unmount();
  }
});

it("forecasts Deep troop loss at the execution second rather than the displayed clock", () => {
  const { store, startsAt } = deepScenario();
  setBlockTimestampSource(() => startsAt);
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
  const interval = Number(store.require("SliceRules", { game_id: 1 }).tick_config.armies_tick_in_seconds);
  const boundary = (Math.floor(startsAt / interval) + 1) * interval;
  const loss = deepArmyPoison(store, army);
  expect(resolveExplorerCombatTroops(store, army, startsAt)?.count).toBe(army.troops.count);
  expect(resolveExplorerCombatTroops(store, army, boundary)?.count).toBe(army.troops.count - loss);
  expect(resolveExplorerCombatTroops(store, army, boundary + interval)?.count).toBe(army.troops.count - 2n * loss);
  expect(store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 }).troops.count).toBe(army.troops.count);
});

it("prices Deep movement from the troops left at the requested second", () => {
  const { store, startsAt } = deepScenario();
  setBlockTimestampSource(() => startsAt);
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
  const interval = Number(store.require("SliceRules", { game_id: 1 }).tick_config.armies_tick_in_seconds);
  const boundary = (Math.floor(startsAt / interval) + 1) * interval;
  const loss = deepArmyPoison(store, army);
  const structureResources = { balanceWithProduction: () => ({ balance: 0 }) } as unknown as ResourceManager;
  const read = (currentDefaultTick: number) =>
    readArmyMovementReadiness({ army, store, structureResources, currentDefaultTick });
  const perTroop = configManager.getTravelFoodCostConfig(ResourcesIds.Knight).travelWheatBurnAmount;
  expect(perTroop).toBeGreaterThan(0);
  expect(read(startsAt)?.foodBlock?.perStep.wheatPayAmount).toBe(
    (Number(army.troops.count) / RESOURCE_PRECISION) * perTroop,
  );
  expect(read(boundary)?.foodBlock?.perStep.wheatPayAmount).toBe(
    (Number(army.troops.count - loss) / RESOURCE_PRECISION) * perTroop,
  );
  expect(read(boundary + interval)?.foodBlock?.perStep.wheatPayAmount).toBe(
    (Number(army.troops.count - 2n * loss) / RESOURCE_PRECISION) * perTroop,
  );
});

it("previews the Deep garrison's opening and repeated exchange before sending each attack", async () => {
  const hud = draw(undefined, deepBattleTargetScenario());
  const labels = () =>
    [...hud.host.querySelectorAll("[data-fight-side]")].map((node) => node.getAttribute("aria-label"));
  try {
    for (const [before, ownLeft, enemyLeft] of [
      [1000, 756, 733],
      [756, 579, 531],
    ]) {
      expect(labels().some((label) => label?.includes(`→ ${ownLeft},`))).toBe(true);
      expect(labels().some((label) => label?.includes(`→ ${enemyLeft},`))).toBe(true);
      expect(hud.button(words.deep.attack)?.disabled).toBe(false);
      await act(async () => hud.button(words.deep.attack)!.click());
      const site = deepSitesInLab(hud.store, hud.scenario.startsAt, 1).find(({ kind }) => kind === HELD)!;
      const answer = hud.scenario.answer(
        {
          kind: "BattleGuard",
          fields: { attacker_id: "201", defender_id: String(site.id) },
          span: [],
        },
        hud.store,
        hud.scenario.startsAt,
      );
      expect(answer.filter(({ model }) => model === "ArmyCombat")).toHaveLength(before === 1000 ? 1 : 0);
      act(() =>
        hud.store.applyFacts(
          answer
            .filter(({ model }) => model !== "BattleEvent")
            .map((fact) => ({ ...fact, value: fact.value === null ? null : wire(fact.value) })),
        ),
      );
      hud.render();
      expect(hud.store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 }).troops.count).toBe(
        BigInt(ownLeft!) * RESOURCE_PRECISION_BIGINT,
      );
      expect(hud.store.require("Guard", { game_id: 1, structure_id: site.id, slot: 1 }).troops.count).toBe(
        BigInt(enemyLeft!) * RESOURCE_PRECISION_BIGINT,
      );
      expect(hud.store.require("ArmyCombat", { game_id: 1, explorer_id: 201 }).last_target).toBe(site.id);
    }
    expect(hud.attack).toHaveBeenCalledTimes(2);
  } finally {
    hud.unmount();
  }
});

it("says what a lost army leaves in its slot only when the Deep fight loses the army", () => {
  const hud = draw(undefined, deepBattleTargetScenario());
  try {
    expect(hud.host.textContent).not.toContain(words.fight.slotRestarts);
    const army = hud.store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
    act(() =>
      hud.store.applyFacts([
        {
          model: "ExplorerTroops",
          key: hud.store.wireKeyOf("ExplorerTroops", army)!,
          value: wire({ ...army, troops: { ...army.troops, count: 20n * RESOURCE_PRECISION_BIGINT } }),
        },
      ]),
    );
    hud.render();
    expect(hud.host.textContent).toContain(words.fight.slotRestarts);
  } finally {
    hud.unmount();
  }
});

it("shows each garrison's share of the next tick from the troops it keeps after the tick's loss", () => {
  const scenario = deepScenario();
  const { store } = scenario;
  const quarry = deepSitesInLab(store, scenario.startsAt, 1).find((site) => site.kind === HELD)!;
  const loss = quarry.rates.poison;
  const held = store.require("Guard", { game_id: 1, structure_id: quarry.id, slot: 1 });
  const home = store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 }).owner;
  store.applyFacts([
    {
      model: "Guard",
      key: store.wireKeyOf("Guard", held)!,
      value: wire({ ...held, troops: { ...held.troops, count: 4n * loss } }),
    },
    {
      model: "Guard",
      key: "0xdeee",
      value: wire({ ...held, slot: 2, troops: { ...held.troops, count: 2n * loss } }),
    },
    {
      model: "GarrisonSlot",
      key: "0xdeed",
      value: wire({ game_id: 1, structure_id: quarry.id, slot: 2, home }),
    },
  ] as never);
  const hud = draw(undefined, scenario);
  try {
    const shares = [...hud.host.querySelectorAll("[data-guard-slot]")].map((node) => node.getAttribute("data-share"));
    expect(shares.sort()).toEqual(["25", "75"]);
  } finally {
    hud.unmount();
  }
});

it("enforces one guard slot per player on the card while allowing reinforcement of the matching slot", () => {
  const hud = drawWithUnpaidTick();
  try {
    const site = deepSitesInLab(hud.store, hud.scenario.startsAt, 1).find((candidate) => candidate.kind === HELD)!;
    const slot = nativeRuleConstants.DEEP_GUARD_SLOTS - 1;
    const army = hud.store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
    const existing = site.garrisons[0]!;
    act(() =>
      hud.store.applyFacts([
        {
          model: "GarrisonSlot",
          key: "0xbaaa",
          value: { game_id: 1, structure_id: site.id, slot, home: army.owner },
        },
        {
          model: "Guard",
          key: "0xbaab",
          value: {
            game_id: 1,
            structure_id: site.id,
            slot,
            destroyed_tick: 0,
            oaths: 0,
            troops: {
              ...existing.troops,
              category: army.troops.category,
              tier: army.troops.tier,
              count: 400n * RESOURCE_PRECISION_BIGINT,
            },
          },
        },
      ]),
    );
    hud.render();
    expect(hud.button(words.deep.reinforceShort)?.disabled).toBe(false);
    expect(hud.button(words.deep.withdraw)?.disabled).toBe(false);
    expect(hud.host.querySelectorAll('[data-empty="add"]')).toHaveLength(0);
    expect(hud.host.querySelectorAll('[data-empty="disabled"]')).toHaveLength(2);

    act(() =>
      hud.store.applyFacts([
        {
          model: "Guard",
          key: "0xbaab",
          value: {
            game_id: 1,
            structure_id: site.id,
            slot,
            destroyed_tick: 0,
            oaths: 0,
            troops: {
              ...existing.troops,
              category: TROOP_TYPES.find((type) => type !== army.troops.category)!,
              tier: army.troops.tier,
              count: 400n * RESOURCE_PRECISION_BIGINT,
            },
          },
        },
      ]),
    );
    hud.render();
    expect(seenText(hud.host)).toContain(words.deep.alreadyGuarding);
    expect(seenText(hud.host)).not.toContain(words.deep.slotsFull(nativeRuleConstants.DEEP_GUARD_SLOTS));
    expect(hud.button(words.deep.guardShort)).toBeUndefined();
    expect(hud.button(words.deep.withdraw)).toBeUndefined();
    expect(hud.host.querySelectorAll('[data-empty="add"]')).toHaveLength(0);

    const homeRow = hud.store.require("Structure", { game_id: 1, entity_id: army.owner });
    const homeAspectRow = hud.store.require("HomeAspect", { game_id: 1, home: army.owner });
    const secondHome = 999n;
    act(() =>
      hud.store.applyFacts([
        {
          model: "Structure",
          key: "0xbaac",
          value: { ...homeRow, entity_id: secondHome },
        },
        {
          model: "HomeAspect",
          key: "0xbaad",
          value: { ...homeAspectRow, home: secondHome },
        },
        {
          model: "GarrisonSlot",
          key: "0xbaaa",
          value: { game_id: 1, structure_id: site.id, slot, home: secondHome },
        },
        {
          model: "ExplorerTroops",
          key: hud.store.wireKeyOf("ExplorerTroops", army)!,
          value: army,
        },
      ]),
    );
    hud.render();
    expect(seenText(hud.host)).toContain(words.deep.alreadyGuarding);
    expect(hud.host.querySelectorAll('[data-empty="add"]')).toHaveLength(0);
    const disabledAdds = [...hud.host.querySelectorAll('[data-empty="disabled"]')];
    expect(disabledAdds).toHaveLength(2);
    expect(disabledAdds.map((tile) => [tile.tagName === "BUTTON", tile.getAttribute("aria-label")])).toEqual(
      Array.from({ length: 2 }, () => [false, `${words.slotEmpty} · ${words.deep.oneSlotPerPlayer}`]),
    );
  } finally {
    hud.unmount();
  }
});

it("reads guard Oaths and active combat relics from the native fact store and reinforces own slot without colliding", async () => {
  const hud = draw();
  const site = () => deepSitesInLab(hud.store, hud.scenario.startsAt, 1).find((candidate) => candidate.kind === HELD)!;
  const army = hud.store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
  const existing = site().garrisons[0]!;
  const ownSlot = nativeRuleConstants.DEEP_GUARD_SLOTS - 1;
  try {
    act(() =>
      hud.store.applyFacts([
        {
          model: "GarrisonSlot",
          key: "0xcaaa",
          value: { game_id: 1, structure_id: site().id, slot: ownSlot, home: army.owner },
        },
        {
          model: "Guard",
          key: "0xcaab",
          value: {
            game_id: 1,
            structure_id: site().id,
            slot: ownSlot,
            destroyed_tick: 0,
            oaths: oathBit(oaths.VITRIOL) | oathBit(oaths.PROTECTION),
            troops: {
              ...existing.troops,
              count: 800n * RESOURCE_PRECISION_BIGINT,
              boosts: {
                ...existing.troops.boosts,
                incr_damage_dealt_percent_num: 1_500,
                incr_damage_dealt_end_at: hud.scenario.startsAt + 600,
                decr_damage_gotten_percent_num: 2_000,
                decr_damage_gotten_end_at: hud.scenario.startsAt - 1,
              },
            },
          },
        },
      ]),
    );
    hud.render();

    const own = hud.detailsOf('[data-guard-slot][data-side="own"]');
    expect(own).toContain(oathName(oaths.VITRIOL));
    expect(own).toContain(oathName(oaths.PROTECTION));
    expect(own).toContain(words.relic.kinds.Blade);
    expect(own).toContain(relicBoostCompactStat("Blade", 1_500));
    expect(own).not.toContain(words.relic.kinds.Ward);

    act(() => hud.button(words.deep.reinforceShort)!.click());
    expect(hud.host.querySelector("[data-deep-transfer='guard']")).not.toBeNull();

    const input = hud.host.querySelector<HTMLInputElement>("[data-deep-transfer] input:not([type=range])")!;
    const slider = hud.host.querySelector<HTMLInputElement>("[data-deep-transfer] input[type='range']")!;
    expect(input.value).toBe("1");
    expect(slider.value).toBe("1");

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "250");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const confirm = hud.lastButton();
    expect(seenText(confirm)).toBe(words.deep.reinforceAmount(250));
    await act(async () => confirm.click());
    expect(hud.guard).toHaveBeenCalledWith(
      expect.objectContaining({
        from_explorer_id: 201,
        to_structure_id: Number(site().id),
        to_guard_slot: ownSlot,
        count: 250 * RESOURCE_PRECISION,
      }),
    );

    const ally = hud.detailsOf('[data-guard-slot][data-side="ally"]');
    expect(ally).toContain(words.unitDetails.noOaths);
    expect(ally).toContain(words.unitDetails.noRelics);
  } finally {
    hud.unmount();
  }
});

it.each([
  ["new", 1],
  ["rerolled", (oaths.REROLLED << 1) | 0x83b],
])("blocks guarding while its army has a %s Oath pick to answer", (_state, oath_pick) => {
  const hud = draw();
  try {
    const key = { game_id: 1, explorer_id: 201 };
    const progress = hud.store.require("ArmyProgress", key);
    act(() =>
      hud.store.applyFacts([
        {
          model: "ArmyProgress",
          key: hud.store.wireKeyOf("ArmyProgress", key)!,
          value: { ...progress, oath_pick },
        },
      ]),
    );
    act(() => hud.button(words.deep.guardShort)!.click());
    expect(hud.host.textContent).toContain(words.deep.oathReadyGuard);
    expect(hud.button(words.deep.guardAmount(1))).toBeUndefined();
    expect(hud.button(words.oathPick.title)?.disabled).toBe(false);
    expect(hud.guard).not.toHaveBeenCalled();
  } finally {
    hud.unmount();
  }
});

it.each([
  [0, "the army's expired relic when guarding an empty slot"],
  [1, "the loaded guard's relics when reinforcing"],
])("signs shared commitment vector %i for %s", async (vector) => {
  const file = resolve(process.cwd(), "../../contracts/l3/world-native/tests/fixtures/troop-transfer-commitments.txt");
  const fields = readFileSync(file, "utf8").trim().split(/\s+/);
  const take = () => Number(fields.shift());
  const timestamp = take();
  const armyOaths = take();
  const armyRelics = (["Blade", "Ward", "StaminaRegen", "Antidote"] as const).map((kind) => ({
    kind,
    carried: take(),
    rank: take(),
    expiresAt: take(),
  }));
  const guardOaths = take();
  const blade = { rank: take(), expiresAt: take() };
  const ward = { rank: take(), expiresAt: take() };
  const antidote = { rank: take(), expiresAt: take() };
  fields.splice(0, 4); // The two armies' training is used only on field merges.
  fields.splice(0, vector * 6);
  const from = take();
  const to = take();
  const armyCount = take();
  const guardCount = take();
  const loaded = take() === 1;
  const commitment = fields.shift()!;
  expect([from, to, loaded]).toEqual([0, 1, vector === 1]);

  const sign = async (clock: number, expected_loadout: string) => {
    const scenario = deepScenario();
    const { store } = scenario;
    const site = deepSitesInLab(store, scenario.startsAt, 1).find(({ kind }) => kind === HELD)!;
    const key = { game_id: 1, explorer_id: 201 };
    const army = store.require("ExplorerTroops", key);
    const rules = store.require("SliceRules", { game_id: 1 });
    const game = store.require("GameRegistry", { game_id: 1 });
    const end = blade.expiresAt + 1;
    const tick = Math.floor(clock / Number(rules.tick_config.armies_tick_in_seconds));
    const progress = store.require("ArmyProgress", key);
    const slot = loaded ? 0 : 3;
    const siteKey = { game_id: 1, structure_id: site.id, slot };
    const count = (troops: number) => BigInt(troops) * RESOURCE_PRECISION_BIGINT;
    store.applyFacts([
      {
        model: "SliceRules",
        key: store.wireKeyOf("SliceRules", rules)!,
        value: wire({ ...rules, day_unit_seconds: end }),
      },
      {
        model: "GameRegistry",
        key: store.wireKeyOf("GameRegistry", game)!,
        value: wire({ ...game, end_at: end, scheduled_end_at: end }),
      },
      { model: "DeepTick", key: "0xdee4", value: wire({ game_id: 1, paid_tick: tick }) },
      { model: "DeepArmy", key: "0xdee7", value: wire({ ...key, last_tick: tick }) },
      {
        model: "ExplorerTroops",
        key: store.wireKeyOf("ExplorerTroops", army)!,
        value: wire({ ...army, troops: { ...army.troops, count: count(armyCount) } }),
      },
      {
        model: "ArmyProgress",
        key: store.wireKeyOf("ArmyProgress", progress)!,
        value: wire({ ...progress, oaths: armyOaths }),
      },
      {
        model: "ArmyRelics",
        key: "0xcab1",
        value: wire({
          ...key,
          blade: armyRelics[0]!.carried,
          ward: armyRelics[1]!.carried,
          plunder: 0,
          stamina_regen: armyRelics[2]!.carried,
          antidote: armyRelics[3]!.carried,
        }),
      },
      ...armyRelics.map(({ kind, rank, expiresAt }, index) => ({
        model: "ArmyRelicEffect",
        key: `0xcace${index}`,
        value: wire({ ...key, kind, rank, expires_at: expiresAt }),
      })),
      ...(loaded
        ? [
            { model: "GarrisonSlot", key: "0xcaaa", value: wire({ ...siteKey, home: army.owner }) },
            {
              model: "Guard",
              key: "0xcaab",
              value: wire({
                ...siteKey,
                destroyed_tick: 0,
                oaths: guardOaths,
                antidote: { rank: antidote.rank, expires_at: antidote.expiresAt },
                troops: {
                  ...army.troops,
                  count: count(guardCount),
                  boosts: {
                    ...army.troops.boosts,
                    incr_damage_dealt_percent_num: blade.rank * nativeRuleConstants.RELIC_BLADE_BPS,
                    incr_damage_dealt_end_at: blade.expiresAt,
                    decr_damage_gotten_percent_num: ward.rank * nativeRuleConstants.RELIC_WARD_BPS,
                    decr_damage_gotten_end_at: ward.expiresAt,
                  },
                },
              }),
            },
          ]
        : []),
    ] as never);
    const hud = draw(clock, scenario);
    try {
      await hud.transfer(loaded ? words.deep.reinforceShort : words.deep.guardShort, armyCount);
      const confirm = [...hud.host.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].at(-1)!;
      expect(hud.guard).not.toHaveBeenCalled();
      await act(async () => confirm.click());
      expect(hud.guard).toHaveBeenCalledOnce();
      expect(hud.guard).toHaveBeenCalledWith(
        expect.objectContaining({
          count: armyCount * RESOURCE_PRECISION,
          to_guard_slot: slot,
          expected_source_ends: true,
          expected_target_empty: !loaded,
          expected_loadout,
        }),
      );
    } finally {
      hud.unmount();
    }
  };

  await sign(timestamp, commitment);
  if (!loaded) return;
  const expiry = blade.expiresAt;
  const active = ({ rank, expiresAt }: { rank: number; expiresAt: number }) =>
    rank > 0 && expiresAt > expiry ? [rank, expiresAt] : [0, 0];
  const relicWords = armyRelics.map((relic) => [relic.carried, ...active(relic)]);
  const servedPlunder = [0, 0, 0];
  await sign(
    expiry,
    hash.computePoseidonHashOnElements([
      armyOaths,
      ...relicWords.slice(0, 2).flat(),
      ...servedPlunder,
      ...relicWords.slice(2).flat(),
      guardOaths,
      ...[blade, ward, antidote].flatMap(active),
    ]),
  );
});

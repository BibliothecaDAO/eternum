// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const waitForAction = vi.hoisted(() => vi.fn());
vi.mock("@/sync/active-game-client", async (original) => ({
  ...(await original<typeof import("@/sync/active-game-client")>()),
  requireActiveGameClient: () => ({ waitForAction }),
}));
vi.mock("@/audio/unit-command-audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/audio/unit-command-audio")>()),
  playUnitCommandSound: () => {},
}));
vi.mock("@/hooks/use-player-profile", () => ({ usePlayerDisplayName: () => "a player" }));

import { GameProvider } from "@/hooks/context/game-context";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { bindChainTime } from "@/sync/chain-time-binding";
import { createGameSyncObserver } from "@/sync/game-sync-observer";
import { words } from "@/ui/design-system/kit/words";
import { landOf, setBlockTimestampSource, setChainProvenTimestampSource } from "@bibliothecadao/eternum";
import { inFlight } from "@/hooks/store/use-actions-in-flight";
import { COMBAT_DETAILS_SURFACE, usePopoverStore } from "@/hooks/store/use-popover-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { campBeside, otherArmyAt, placeSite, SITE, SITE_TILE } from "@/ui/features/frontier/sites/site-fixture";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { nativeTilePackingConstants } from "../../../../../../../contracts/l3/world-native/schema/client.gen";
import { nativeCommandBits } from "../../../../../../../contracts/l3/world-native/schema/commands.gen";
import { nativeFamilyConstants } from "../../../../../../../contracts/l3/world-native/schema/balance.gen";
import { ActorType, BiomeType, BiomeTypeToId, TroopType } from "@bibliothecadao/types";
import { QuickAttackPreview } from "./quick-attack-preview";

const ARMY = 201;
const ENEMY = 301;
/** The player's army and another player's army beside it, as the attack's preview names them. */
const attacker = { type: ActorType.Explorer, id: ARMY, hex: { x: 41, y: 2 }, alt: false };
const target = { type: ActorType.Explorer, id: ENEMY, hex: { x: 42, y: 2 }, alt: false };
/** The camp beside the army, its guard the structure's: the preview's structure path. */
const camp = { type: ActorType.Structure, id: SITE, hex: { x: SITE_TILE.col, y: SITE_TILE.row }, alt: false };
const CONFIRMED_SECOND = 360;
const heads = createGameSyncObserver({ reportProgress: () => undefined, onSetupCompleted: () => undefined });
const headAt = (timestamp: number, preconfirmed: boolean) =>
  heads.onHead?.({ block: timestamp, preconfirmed, timestamp });

beforeEach(() => {
  useChainTimeStore.setState({ nowMs: null });
  bindChainTime();
  headAt(CONFIRMED_SECOND, false);
});

afterEach(() => {
  useUIStore.getState().selectOnMap(null);
  usePopoverStore.getState().close();
  vi.unstubAllGlobals();
  setBlockTimestampSource(null);
  setChainProvenTimestampSource(null);
});

/**
 * The attack's preview over the map, the player's army selected with another tile's card open (a click elsewhere keeps
 * the army): the preview reads where the attacker stands from the attacker, never from the map's selected tile.
 */
const preview = (
  armyStamina: bigint,
  aimAt: typeof target = target,
  battleCooldownEnd?: number,
  inTheForest = false,
) => {
  const { store } = campBeside("Camp", true, armyStamina);
  placeSite(store);
  otherArmyAt(store, target.hex.x, target.hex.y);
  const rules = store.require("SliceRules", { game_id: 1 });
  const land =
    BigInt(BiomeTypeToId[inTheForest ? BiomeType.Taiga : BiomeType.Grassland]) *
    BigInt(nativeTilePackingConstants.BIOME_SCALE);
  store.applyFacts([
    {
      model: "SliceRules",
      key: "0x100",
      value: {
        ...rules,
        day_unit_seconds: 0,
        mode_rules: 0,
        command_mask: BigInt(rules.command_mask) | BigInt(nativeCommandBits.Battle),
        battle_config: { ...rules.battle_config, regular_immunity_ticks: 0 },
        troop_damage_config: { ...rules.troop_damage_config, damage_biome_bonus_num: inTheForest ? 3_000 : 0 },
      },
    },
    { model: "ExpeditionSite", key: "0x72", value: null },
    {
      model: "TileOpt",
      key: "0x72011",
      value: { game_id: 1, col: target.hex.x, row: target.hex.y, alt: false, data: land },
    },
  ] as never);
  if (inTheForest) {
    const enemy = store.require("ExplorerTroops", { game_id: 1, explorer_id: ENEMY });
    const registry = store.require("GameRegistry", { game_id: 1 });
    store.applyFacts([
      {
        model: "GameRegistry",
        key: store.wireKeyOf("GameRegistry", registry),
        value: { ...registry, family: nativeFamilyConstants.BLITZ },
      },
      {
        model: "ExplorerTroops",
        key: "0x90",
        value: { ...enemy, troops: { ...enemy.troops, category: TroopType.Paladin } },
      },
    ] as never);
  }
  if (battleCooldownEnd !== undefined) {
    const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: ARMY });
    store.applyFacts([
      {
        model: "ExplorerTroops",
        key: "0x74",
        value: { ...army, troops: { ...army.troops, battle_cooldown_end: battleCooldownEnd } },
      },
    ] as never);
  }
  const attack = vi.fn(() => Promise.resolve({ transaction_hash: "0x1" }));
  useUIStore.getState().selectOnMap({ kind: "army", entityId: ARMY, tile: { col: 30, row: 5 } });
  usePopoverStore.getState().openSurface({
    id: "quick-attack",
    anchor: { left: 0, right: 0, top: 0, bottom: 0 },
    content: null,
  });
  const host = document.createElement("div");
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      <GameProvider
        value={{ store, systemCalls: { attack_explorer_vs_explorer: attack } } as unknown as GameClientSetup}
        account={{ address: "0x111", account: { address: "0x111" } } as never}
      >
        <QuickAttackPreview attacker={attacker} target={aimAt} />
      </GameProvider>,
    ),
  );
  const attackButton = () =>
    [...host.querySelectorAll("button")].find((button) => button.textContent === "Attack") as HTMLButtonElement;
  const sides = () =>
    [...host.querySelectorAll('[role="img"][aria-label*="→"]')].map((side) => side.getAttribute("aria-label"));
  return { host, attack, attackButton, sides };
};

describe("Blitz's attack preview for the selected army", () => {
  it("opens with the stamina the attack needs, projected forecast, and Attack disabled when the army lacks it", () => {
    const { host, attack, attackButton, sides } = preview(5n);

    expect(host.querySelector("[role=alert]")?.textContent).toMatch(/^Needs \d+ stamina, have 5( · in .+)?$/);
    expect(sides()).toEqual([
      expect.stringMatching(/^Your forces [\d,]+ → [\d,]+, −[\d,]+ · \d+% lost$/),
      expect.stringMatching(/^Enemy army [\d,]+ → [\d,]+, −[\d,]+ · \d+% lost$/),
    ]);
    expect(attackButton().disabled).toBe(true);
    act(() => attackButton().click());
    expect(attack).not.toHaveBeenCalled();
  });

  it("draws the projected fight sides against a camp's guard short of stamina while Attack stays disabled", () => {
    const { attackButton, sides } = preview(5n, camp);

    expect(sides()).toEqual([
      expect.stringMatching(/^Your forces [\d,]+ → [\d,]+, −[\d,]+ · \d+% lost$/),
      expect.stringMatching(/^Active guard [\d,]+ → [\d,]+, −[\d,]+ · \d+% lost$/),
    ]);
    expect(attackButton().disabled).toBe(true);
  });

  it("strikes again at once after an attack in a pre-confirmed block while the confirmed head is two seconds behind", () => {
    const attackSecond = CONFIRMED_SECOND + 2;
    headAt(attackSecond, true);
    const { host, attackButton } = preview(100n, target, attackSecond);

    expect(host.querySelector("[role=alert]")?.textContent ?? "").not.toContain(words.attackRefusal.cooldown);
    expect(attackButton().disabled).toBe(false);
  });

  it("holds the army on cooldown until the newest head reaches its cooldown's end", () => {
    const { host, attackButton } = preview(100n, target, CONFIRMED_SECOND + 30);

    expect(host.querySelector("[role=alert]")?.textContent).toMatch(new RegExp(`^${words.attackRefusal.cooldown} · `));
    expect(attackButton().disabled).toBe(true);
  });

  it("reads what each side keeps once the attack can be made", () => {
    const { sides } = preview(100n);

    expect(sides()).toHaveLength(2);
    for (const side of sides()) expect(side).not.toMatch(/→ —$/);
  });

  it.each([
    ["ready to attack", 100n, undefined],
    ["short of stamina", 5n, undefined],
    ["on cooldown", 100n, CONFIRMED_SECOND + 30],
  ])("names the land under the fight and what it gives each side, %s", (_, stamina, cooldownEnd) => {
    const { host } = preview(stamina, target, cooldownEnd, true);
    const percentOf = (side: string) =>
      host.querySelector(`[data-fight-side="${side}"] [data-army-on-land] b`)?.textContent;

    expect(host.querySelector(`[data-fight-land="${BiomeType.Taiga}"]`)?.textContent).toBe(
      words.land[landOf(BiomeType.Taiga, nativeFamilyConstants.BLITZ)!].fight,
    );
    expect([percentOf("ours"), percentOf("theirs")]).toEqual(["+30%", "-30%"]);
  });

  it("says nothing of the land where land changes no fight", () => {
    expect(preview(100n).host.querySelector("[data-fight-land], [data-army-on-land]")).toBeNull();
  });

  // Owner, 27 October 2026: "yes" to the army staying selected after an attack on a phone, as on a desktop.
  it.each([
    ["a phone", false],
    ["a desktop", true],
  ])(
    "on %s, keeps the army selected after its attack is sent, so its next order is one click away",
    async (_, desktop) => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: desktop && query.includes("min-width"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
      let applied = (_: object) => {};
      waitForAction.mockReturnValue(new Promise((resolve) => (applied = resolve)));
      const { attack, attackButton } = preview(100n);

      expect(attackButton().disabled).toBe(false);
      await act(async () => attackButton().click());
      expect(inFlight("army", ARMY)).toEqual({ order: "attack", target: ENEMY });
      expect(usePopoverStore.getState().surface).toBeNull();
      const nextSurface = { id: COMBAT_DETAILS_SURFACE, content: null };
      act(() => usePopoverStore.getState().openSurface(nextSurface));
      await act(async () => applied({ hash: "0x1", block: 9, status: "SUCCEEDED" }));

      expect(attack).toHaveBeenCalledWith(expect.objectContaining({ aggressor_id: ARMY, defender_id: ENEMY }));
      expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);
      expect(usePopoverStore.getState().surface?.id).toBe(COMBAT_DETAILS_SURFACE);
      expect(inFlight("army", ARMY)).toBeUndefined();
    },
  );
});

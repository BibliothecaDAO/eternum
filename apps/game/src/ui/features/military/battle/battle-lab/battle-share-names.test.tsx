// @vitest-environment jsdom
// The live battle's Share text, from the reviewer's case (review-player-name-one-rule-2): the attacker is already named,
// the defender's identity is held while the real BattleLab settles on stable combat facts, then only the defender's
// answer lands. The text Share sends must carry it: a name, "—" for a failed ask, the unclaimed name for none.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
const held = vi.hoisted(() => ({
  answer: undefined as undefined | ((name: string | null, fail: boolean) => void),
  live: null as any,
  account: { address: "0x5eedaa00" },
}));
vi.mock("@realms-world/identity", async (original) => ({
  ...(await original<typeof import("@realms-world/identity")>()),
  fetchIdentityProfiles: (_origin: string, accounts: string[]) => {
    if (accounts.every((a) => BigInt(a) === BigInt(held.account.address)))
      return Promise.resolve(Object.fromEntries(accounts.map((a) => [a, { name: "Raider", portrait: null }])));
    return new Promise((resolve, reject) => {
      held.answer = (name, fail) =>
        fail
          ? reject(new Error("identity 503"))
          : resolve(Object.fromEntries(accounts.map((a) => [a, { name, portrait: null }])));
    });
  },
}));
vi.mock("@bibliothecadao/eternum", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/eternum")>()),
  getGuildFromPlayerAddress: () => null,
  configManager: {
    getCombatRules: () => ({}),
    getCombatConfig: () => ({ stamina_attack_req: 1 }),
  },
  CombatSimulator: class {
    simulateBattle() {
      const outcome = { attackerDamage: 1, defenderDamage: 1, attackerStamina: 90, defenderStamina: 90 };
      return { ok: true, ...outcome };
    }
  },
}));
vi.mock("./use-battle-lab-live-data", () => ({ useBattleLabLiveData: () => held.live }));
vi.mock("@/hooks/helpers/use-block-timestamp", () => ({ useCurrentDefaultTick: () => 360 }));
vi.mock("./army-column", () => ({ ArmyColumn: () => null }));
vi.mock("./biome-environment-bar", () => ({ BiomeEnvironmentBar: () => null }));
vi.mock("./combat-parameters-panel", () => ({ CombatParametersPanel: () => null }));
vi.mock("./outcome-banner", () => ({ OutcomeBanner: () => null }));
vi.mock("./outcome-strip", () => ({ OutcomeStrip: () => null }));
vi.mock("@/ui/design-system/kit/hud-elements", () => ({
  HudWindow: ({ children }: any) => <section>{children}</section>,
  HudCheck: () => null,
  HudNotice: () => null,
  HudTabs: () => null,
  HudButton: ({ children, onClick, disabled }: any) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));
import { BattleLab } from "./battle-lab";
import { getPlayerDisplayName } from "@/services/identity/player-profiles";
import { InGame } from "@/testing/in-game";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { message, TroopTier, TroopType } from "@bibliothecadao/types";

const EMPTY_GAME = new NativeFactStore();
it.each([
  ["0x5eedba01", "Maelis", false, "Maelis"],
  ["0x5eedba02", null, true, "—"],
  ["0x5eedba03", null, false, "Lord ba03"],
] as const)(
  "updates a live battle's shared text when only defender identity answers %s",
  async (owner, name, failed, expected) => {
    getPlayerDisplayName(held.account.address);
    await vi.waitFor(() => expect(getPlayerDisplayName(held.account.address)).toBe("Raider"));
    const army = {
      stamina: 100,
      troopCount: 100,
      troopType: TroopType.Knight,
      tier: TroopTier.T1,
      battle_cooldown_end: 0,
      oaths: 0,
    };
    held.live = {
      snapshot: {
        biome: "Grassland",
        attackerType: "army",
        attackerEntityId: 7,
        guards: [],
        guardSlot: null,
        armyAttacker: army,
        defender: army,
        defenderAlt: false,
      },
      forecast: {
        outcome: "refused",
        refusal: "cooldown",
        sides: {
          attacker: { tile: { col: 0, row: 0, alt: false }, guarding: false },
          defender: { tile: { col: 1, row: 0, alt: false }, guarding: false },
          queued: [],
        },
      },
      target: { id: 8, addressOwner: BigInt(owner), hex: { x: 1, y: 0 }, targetType: "Army" },
      targetResources: [],
      isLoading: false,
    };
    const host = document.createElement("div"),
      root = createRoot(host);
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const share = () => {
      const button = [...host.querySelectorAll("button")].find((b) => b.textContent === message("notice.shareBattle"))!;
      expect(button).toBeDefined();
      act(() => button.click());
      return new URL(String(opened.mock.lastCall![0])).searchParams.get("text")!;
    };
    try {
      await act(async () =>
        root.render(
          <InGame store={EMPTY_GAME} systemCalls={{}} player={held.account.address}>
            <BattleLab mode="live" />
          </InGame>,
        ),
      );
      await vi.waitFor(() => expect(held.answer).toBeDefined());
      expect(share()).toContain("…");
      await act(async () => held.answer!(name, failed));
      await vi.waitFor(() => expect(share()).toContain(expected));
      expect(getPlayerDisplayName(owner)).toBe(expected);
      const text = share();
      console.log("BATTLE_SHARE_AFTER_NAME", JSON.stringify({ direct: getPlayerDisplayName(owner), text }));
      expect(text).toContain(expected);
      expect(text).not.toContain("…");
    } finally {
      await act(async () => root.unmount());
      opened.mockRestore();
      held.answer = undefined;
    }
  },
);

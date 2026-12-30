import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { configManager, oathBit } from "@bibliothecadao/eternum";
import { type NativeFactStore, nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import { oathsHeldElsewhere } from "@bibliothecadao/eternum/troop-stamina";
import { RealmLevels, TroopType } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { InGame } from "@/testing/in-game";
import { words } from "@/ui/design-system/kit/words";
import armyRow from "../../../../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { frontierDay } from "../deploy/deploy-fixture";
import { FrontierOathPick } from "./oath-pick";

const [PICKER, HOLDER] = [80, 81];
const PICK = oaths.POWER - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);

const progress = (explorer: number, held: number, pick = 0) => ({
  model: "ArmyProgress",
  key: `0xaf${explorer}`,
  value: { game_id: 1, explorer_id: explorer, logistics: 0, oath_slots: 1, oaths: held, oath_pick: pick },
});

const holderPlace = (explorer: number, held: number, day = 0) => ({
  model: "RealmSlot",
  key: "0x91",
  value: {
    game_id: 1,
    structure_id: 7,
    slot: 1,
    explorer_id: explorer,
    stamina: { amount: "0", settled_at: "350", remainder: 0 },
    day,
    refills: 0,
    oaths: held,
  },
});

const deepGuard = (home: number, held: number) => [
  {
    model: "TileOccupancy",
    key: "0xd0",
    value: { game_id: 1, alt: false, col: 20, row: 20, entity_id: 900, category: 1, is_structure: true },
  },
  { model: "GarrisonSlot", key: "0xd1", value: { game_id: 1, structure_id: 900, slot: 0, home } },
  { model: "DeepSite", key: "0xd2", value: { game_id: 1, entity_id: 900, kind: 1, ring: 1, day: 0, aspect: 1 } },
  {
    model: "Guard",
    key: "0xd3",
    value: {
      game_id: 1,
      structure_id: 900,
      slot: 0,
      troops: armyRow.expected.value.troops,
      destroyed_tick: 0,
      oaths: held,
      antidote: { rank: 0, expires_at: "0" },
    },
  },
];

let host: HTMLDivElement;
let root: Root;
let day: ReturnType<typeof frontierDay>;

const elsewhere = (store: NativeFactStore) => oathsHeldElsewhere(store, { game_id: 1, explorer_id: BigInt(PICKER) });

beforeEach(() => {
  day = frontierDay(RealmLevels.City, [TroopType.Knight, TroopType.Archer]);
  day.store.applyFacts([progress(PICKER, 0, PICK), progress(HOLDER, oathBit(oaths.POWER))] as never);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => {
    root.unmount();
    useUIStore.setState((ui) => ({ entityActions: { ...ui.entityActions, selectedEntityId: null } }));
  });
  host.remove();
});

it("counts what another army, an empty place of today and a Deep guard of the Realm hold, and nothing else", () => {
  const { store } = day;
  expect(configManager.getActiveGameId()).toBe(1);
  expect(elsewhere(store)).toBe(oathBit(oaths.POWER));

  store.applyFacts([holderPlace(0, oathBit(oaths.FOX))] as never);
  expect(elsewhere(store)).toBe(oathBit(oaths.FOX));
  store.applyFacts([holderPlace(0, oathBit(oaths.FOX), 1)] as never);
  expect(elsewhere(store)).toBe(0);

  store.applyFacts(deepGuard(7, oathBit(oaths.VITRIOL)) as never);
  expect(elsewhere(store)).toBe(oathBit(oaths.VITRIOL));
  store.applyFacts(deepGuard(8, oathBit(oaths.VITRIOL)) as never);
  expect(elsewhere(store)).toBe(0);
});

it("keeps a card the Realm already swore in sight, closed to swearing and open to a reroll", () => {
  standGameInterfaceInTestPage();
  act(() => {
    useUIStore.setState((ui) => ({ entityActions: { ...ui.entityActions, selectedEntityId: PICKER } }));
    root.render(
      <InGame store={day.store}>
        <FrontierOathPick realm={day.row} />
      </InGame>,
    );
  });
  const card = (oath: number) => document.querySelector<HTMLButtonElement>(`[data-oath-id="${oath}"]`)!;
  expect([oaths.POWER, oaths.FOX, oaths.RAGE].map((oath) => card(oath).getAttribute("aria-disabled"))).toEqual([
    "true",
    null,
    null,
  ]);
  expect(card(oaths.POWER).textContent).toContain(words.oathPick.swornInRealm);
  expect(card(oaths.FOX).textContent).not.toContain(words.oathPick.swornInRealm);
  expect(card(oaths.FOX).getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector<HTMLElement>("[data-oath-swear]")?.dataset.oathSwear).toBe(String(oaths.FOX));
});

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { GameProvider } from "@/hooks/context/game-context";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { campFightScenario } from "@/lab/game/camp-fight-scenario";
import { etherealDepthsScenario } from "@/lab/game/ethereal-depths-scenario";
import { armyDay, armyProgress } from "@/lab/game/spire-scenario";
import { veilBossScenario } from "@/lab/game/supply-post-scenario";
import { lessonShownOnMap } from "@/three/scenes/worldmap-lesson-request";
import { type LabScenario, wire } from "@/testing/frontier/facts";
import { pinChainTicks } from "@/testing/frontier/frontier-hud-page";
import { nonEmpty } from "@/testing/non-empty";
import { words } from "@/ui/design-system/kit/words";
import { attacksToWin, configManager, readExpeditionRules, setBlockTimestampSource } from "@bibliothecadao/eternum";
import type { GameClientSetup, NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { RealmLevels, RESOURCE_PRECISION_BIGINT, TroopTier } from "@bibliothecadao/types";
import { closeQuestDock, toggleQuestDock } from "../day/quest-dock";
import { SITE } from "../sites/site-fixture";
import { SPIRE_ARMY } from "../spire-fixture";
import { useMarkMapLesson } from "./map-lesson";
import { OPENING } from "./opening";
import { useOpeningStore } from "./opening-store";
import { useOpening } from "./use-opening";

let root: ReturnType<typeof createRoot> | null = null;
let closeLesson: () => void = () => undefined;
beforeEach(() => {
  localStorage.clear();
  useOpeningStore.setState({ ...useOpeningStore.getInitialState(), loaded: true }, true);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  closeQuestDock();
  setBlockTimestampSource(null);
  useUIStore.getState().deselectEntity();
});

const EARLIER_LESSONS = ["barracks", "deploy", "daily-quest", "essence", "quest", "day-end", "oath"];

const playLessons = ({ store, startsAt }: LabScenario, seen: readonly string[] = EARLIER_LESSONS) => {
  configManager.setActiveGame(1);
  configManager.setStore(store);
  setBlockTimestampSource(() => startsAt);
  pinChainTicks(startsAt);
  useOpeningStore.setState({ seen: new Set(seen), showing: null, confirmed: null });
  let line: ReturnType<typeof useOpening>["line"] = null;
  const Lessons = () => {
    const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
    const opening = useOpening(readExpeditionRules(store, 1)!, realm);
    line = opening.line;
    closeLesson = opening.dismiss;
    useMarkMapLesson(line);
    return null;
  };
  root = createRoot(document.createElement("div"));
  act(() =>
    root!.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <Lessons />
      </GameProvider>,
    ),
  );
  return () => line;
};

it("keeps the lesson available while the quest occupies the tracker", () => {
  const line = playLessons(veilBossScenario());
  expect(line()).toMatchObject({ moment: "spire", status: "showing" });
  act(() => toggleQuestDock());
  expect(line()).toMatchObject({ moment: "spire", status: "showing" });
  act(() => closeQuestDock());
  expect(line()).toMatchObject({ moment: "spire", status: "showing" });
});

const soldiers = (count: number) => BigInt(count) * RESOURCE_PRECISION_BIGINT;

const armyOf = (store: NativeFactStore, count: number) => {
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  return {
    model: "ExplorerTroops",
    key: store.wireKeyOf("ExplorerTroops", army)!,
    value: wire({ ...army, troops: { ...army.troops, count: soldiers(count) } }),
  };
};
const guardedBy = (store: NativeFactStore, count: number) => {
  const guard = store.require("Guard", { game_id: 1, structure_id: BigInt(SITE), slot: 0 });
  return {
    model: "Guard",
    key: store.wireKeyOf("Guard", guard)!,
    value: wire({ ...guard, troops: { ...guard.troops, count: soldiers(count) } }),
  };
};
const castleAt = (store: NativeFactStore, level: RealmLevels) => {
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  return {
    model: "Structure",
    key: store.wireKeyOf("Structure", realm)!,
    value: wire({ ...realm, base: { ...realm.base, level } }),
  };
};

const bossFight = ({ army, boss, level }: { army: number; boss: number; level: RealmLevels }) => {
  const scenario = veilBossScenario();
  const { store } = scenario;
  store.applyFacts([armyOf(store, army), guardedBy(store, boss), castleAt(store, level)] as never);
  const wins = (count: number) => {
    store.applyFacts([armyOf(store, count)] as never);
    const key = (entity_id: number) => ({ game_id: 1, entity_id });
    const attacks = attacksToWin(store, key(SPIRE_ARMY), key(SITE), scenario.startsAt);
    store.applyFacts([armyOf(store, army)] as never);
    return attacks;
  };
  return { scenario, wins };
};

const FIGHTS = [RealmLevels.Settlement, RealmLevels.City, RealmLevels.Kingdom, RealmLevels.Empire].flatMap((level) =>
  [2_000, 3_000, 9_000, 25_000, 60_000].flatMap((army) => [500, 10_000, 30_000].map((boss) => ({ level, army, boss }))),
);

it("sends an army at the Veil's boss only where it wins, and else names what would: the Castle or a bigger army", () => {
  const told = nonEmpty(FIGHTS).map((fight) => {
    const { scenario, wins } = bossFight(fight);
    const line = playLessons(scenario)()!;
    expect(line.moment).toBe("spire");
    const said = words.opening.sights.spire(line.rules);
    const attacks = wins(fight.army);
    const where = JSON.stringify(fight);
    expect(OPENING.spire.actsWhen(line.rules), where).toBe(typeof attacks === "number");
    const boss = line.rules.veil!.boss!;
    if (typeof attacks === "number") {
      expect(said, where).toBe(words.opening.winsIn(attacks));
    } else {
      const largest = wins(configManager.getMaxArmySize(fight.level, TroopTier.T1));
      expect(boss, where).toEqual({ attacks: null, needs: typeof largest === "number" ? "army" : "castle" });
      expect(words.opening.lines.spire(line.rules)).not.toBe(
        words.opening.lines.spire({ ...line.rules, veil: { boss: { attacks: 1 } } }),
      );
    }
    act(() => root!.unmount());
    root = null;
    return boss.attacks === null ? boss.needs : "wins";
  });
  expect(new Set(told)).toEqual(new Set(["wins", "castle", "army"]));
});

it("closes the Veil's lesson with its done line once the boss is beaten", () => {
  const { scenario } = bossFight({ army: 20_000, boss: 500, level: RealmLevels.Kingdom });
  const line = playLessons(scenario);
  expect(line()).toMatchObject({ moment: "spire", status: "showing" });
  const { store } = scenario;
  const [boss] = [...store.rows("VeilBoss")];
  act(() =>
    store.applyFacts([
      { model: "VeilBoss", key: store.wireKeyOf("VeilBoss", boss!)!, value: wire({ ...boss!, beaten: true }) },
    ] as never),
  );
  expect(line()).toMatchObject({ moment: "spire", status: "completed" });
});

it("leaves the Surface crossing warning at the army and still teaches the boss in the Veil", () => {
  const warned = playLessons(etherealDepthsScenario(), [...EARLIER_LESSONS, "explore", "attack"]);
  expect(warned()?.moment).toBe("well-lore");
  act(() => closeLesson());
  const closed = [...useOpeningStore.getState().seen];
  expect(closed).not.toContain("spire");
  act(() => root!.unmount());
  const inTheVeil = playLessons(
    bossFight({ army: 2_000, boss: 10_000, level: RealmLevels.Settlement }).scenario,
    closed,
  );
  expect(inTheVeil()).toMatchObject({ moment: "spire", status: "showing" });
  expect(words.opening.sights.spire(inTheVeil()!.rules)).toBe(words.opening.veilNeeds.castle);
  act(() => closeLesson());
  expect(inTheVeil()?.moment).not.toBe("spire");
});

it("lights the first enemy only for an army that wins against it", () => {
  const lessonAgainst = (guard: number) => {
    const scenario = campFightScenario();
    scenario.store.applyFacts([guardedBy(scenario.store, guard)] as never);
    const line = playLessons(scenario, [...EARLIER_LESSONS, "spire"])()!;
    const seen = { moment: line.moment, acts: OPENING.attack.actsWhen(line.rules), lit: lessonShownOnMap()?.kind };
    act(() => root!.unmount());
    root = null;
    return seen;
  };
  expect(lessonAgainst(100)).toEqual({ moment: "attack", acts: true, lit: "attack" });
  expect(lessonAgainst(60_000)).toEqual({ moment: "attack", acts: false, lit: undefined });
});

const WEAK_ARMY = 203;

const weakArmyBeside = (store: NativeFactStore) => {
  const first = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const at = store.entityOccupancy(1, SPIRE_ARMY)!;
  return [
    {
      model: "ExplorerTroops",
      key: "0x1ab97",
      value: wire({ ...first, explorer_id: WEAK_ARMY, troops: { ...first.troops, count: soldiers(1) } }),
    },
    {
      model: "TileOccupancy",
      key: "0x1ab98",
      value: wire({ ...at, col: at.col, row: at.row + 1, entity_id: WEAK_ARMY }),
    },
    armyProgress(store, WEAK_ARMY),
    armyDay(store, WEAK_ARMY),
  ];
};

it("says the next press of the first fight, and sends only the army that wins", () => {
  const scenario = campFightScenario();
  scenario.store.applyFacts([guardedBy(scenario.store, 100), ...weakArmyBeside(scenario.store)] as never);
  const lesson = playLessons(scenario, [...EARLIER_LESSONS, "spire"]);
  const said = () => words.opening.sights.attack(lesson()!.rules);
  const pick = (entityId: number) =>
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId, tile: null }));
  expect(said()).toBe(words.opening.nextPress.army);
  pick(SPIRE_ARMY);
  expect(said()).toBe(words.opening.nextPress.enemy);
  pick(WEAK_ARMY);
  expect(said()).toBe(words.opening.winsIn(null));
  expect(lessonShownOnMap()).toBeNull();
});

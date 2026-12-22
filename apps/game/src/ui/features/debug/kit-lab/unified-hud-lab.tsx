import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { LAB_SESSION } from "@/shell/lab/app-lab-fixtures";
import { answerLabChat } from "@/shell/lab/lab-chat";
import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { useHudMode } from "@/hooks/use-hud-mode";
import { SurfaceHost } from "@/ui/design-system/molecules/popover";
import { QuickAttackPreview } from "@/ui/features/military/battle/quick-attack-preview";
import { GameHud } from "@/ui/layouts/game-hud";
import { hudFor } from "@/ui/layouts/hud-for";
import { gameStartHeadline } from "@/ui/features/news-headlines/game-start-headline";
import { NewsHeadlineBanner } from "@/ui/features/news-headlines/news-headline-banner";
import { readExpeditionRules, structureMapPosition } from "@bibliothecadao/eternum";
import { nativeResearchConstants, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  ActorType,
  ResourcesIds,
  StructureType,
  TileOccupier,
  RESOURCE_PRECISION_BIGINT,
  VICTORY_POINTS_MULTIPLIER,
} from "@bibliothecadao/types";
import { gameEndTimeline } from "@/three/effects/endgame/sequence";
import { mountInterfaceOn } from "@/three/game-ui/interface-page";
import { HUD_COLORS } from "@/tokens";
import { useEffect, useRef } from "react";
import { useParams } from "react-router-dom";

import ROW_SET from "../../../../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { PLAYER } from "../../../../testing/frontier/fixture-game";
import { LabGame } from "../../../../testing/frontier/lab-game";

const VIEWS = {
  blitz: { mode: "blitz", spectating: false, finished: false, army: false, attack: false },
  "blitz-build": { mode: "blitz", spectating: false, finished: false, army: false, attack: false, stocked: true },
  "blitz-start": {
    mode: "blitz",
    spectating: false,
    finished: false,
    army: false,
    attack: false,
    stocked: true,
    start: true,
  },
  "blitz-attack": { mode: "blitz", spectating: false, finished: false, army: true, attack: true },
  // The same attack with the army at 5 stamina: no forecast, the sides with a dash and the shortfall under them.
  "blitz-attack-short": { mode: "blitz", spectating: false, finished: false, army: true, attack: true, tired: true },
  frontier: { mode: "frontier", spectating: false, finished: false, army: false, attack: false },
  "frontier-army": { mode: "frontier", spectating: false, finished: false, army: true, attack: false },
  "blitz-spectator": { mode: "blitz", spectating: true, finished: false, army: false, attack: false },
  "blitz-finished": { mode: "blitz", spectating: true, finished: true, army: false, attack: false },
  "blitz-ending": { mode: "blitz", spectating: false, finished: false, army: false, attack: false, ending: true },
  "blitz-out": { mode: "blitz", spectating: false, finished: false, army: false, attack: false, out: true },
  "blitz-out-watching": { mode: "blitz", spectating: true, finished: false, army: false, attack: false, out: true },
} as const;

type View = keyof typeof VIEWS;
/** Every view, by the name in its address, with the game it plays: the HUD room lists them. */
export const UNIFIED_VIEWS = (Object.keys(VIEWS) as View[]).map((name) => ({
  name,
  frontier: VIEWS[name].mode === "frontier",
}));

/**
 * Dev only: the in-game HUD as the game mounts it (a desktop's columns, a phone's compact HUD), every mode's, on the
 * lab's game, at /lab/kit/unified/<view>: blitz, blitz-attack, blitz-attack-short, blitz-build, blitz-start, frontier, frontier-army,
 * blitz-spectator, blitz-finished, blitz-out, blitz-out-watching. Frontier's states on the same HUD are the Frontier HUD
 * lab's, /lab/kit/hud/<state>.
 */
export const UnifiedHudLab = () => {
  const { view = "blitz" } = useParams();
  const shown: View = view in VIEWS ? (view as View) : "blitz";
  return <ViewLab key={shown} view={shown} />;
};

const ViewLab = ({ view }: { view: View }) => {
  const { mode, spectating, finished, army, attack } = VIEWS[view];
  const stocked = "stocked" in VIEWS[view];
  const start = "start" in VIEWS[view];
  const out = "out" in VIEWS[view];
  const tired = "tired" in VIEWS[view];
  const ending = "ending" in VIEWS[view];
  const frontier = mode === "frontier";
  useHudMode(mode);
  // The lab's player is signed in, as a player in a game is, and chat connects to the lab's chat server, in the tab.
  useEffect(() => {
    const restore = answerLabChat({});
    useIdentitySessionStore.getState().applySession(LAB_SESSION);
    return restore;
  }, []);
  return (
    <>
      {frontier ? <DrawnGround /> : <PlainGround />}
      <LabGame
        mode={mode}
        spectating={spectating}
        finished={finished}
        facts={(store) => [
          ...(frontier ? [] : pointsRace(store)),
          ...(army
            ? [
                ...(frontier ? labArmyInRealmSlot(store) : labArmyOut(store, tired ? TIRED_STAMINA : LAB_ARMY_STAMINA)),
                ...(attack ? enemyArmyBeside(store) : []),
              ]
            : stocked
              ? stockedRealm()
              : out
                ? lastRealmLost(store)
                : []),
        ]}
      >
        {(store) => {
          const rules = frontier ? readExpeditionRules(store, 1) : null;
          return (
            <>
              <GameHud hud={hudFor(mode, rules !== null)} rules={rules} />
              {attack && <AttackForecast store={store} />}
              {start && <GameStartNews />}
              {ending && <MatchEnds store={store} />}
              {/* The surfaces a HUD control opens, drawn where the game's world layout draws them. */}
              <SurfaceHost />
            </>
          );
        }}
      </LabGame>
    </>
  );
};

const PlainGround = () => (
  <div
    aria-hidden
    data-lab="unified"
    className="fixed inset-0 bg-[radial-gradient(ellipse_at_center,theme(colors.kit.line),theme(colors.kit.ground))]"
  />
);

const DrawnGround = () => {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mounting = mountInterfaceOn(page.current!, HUD_COLORS.ground).catch((cause: unknown) =>
      console.error("interface_page_failed", { cause }),
    );
    return () => void mounting.then((unmount) => unmount?.());
  }, []);
  return <div ref={page} data-lab="unified" className="fixed inset-0" />;
};

/** The news that the game has begun, as the game shows it over the HUD. */
const GameStartNews = () => <NewsHeadlineBanner headline={gameStartHeadline(0)} />;

const MatchEnds = ({ store }: { store: NativeFactStore }) => {
  useEffect(() => {
    gameEndTimeline.observe(1, false, 0);
    const registry = store.require("GameRegistry", { game_id: 1 });
    store.applyFacts([{ model: "GameRegistry", key: "0x3", value: { ...registry, end_at: "300" } }] as never);
    let frame = 0;
    let last = performance.now();
    const drawVeil = (now: number) => {
      gameEndTimeline.observe(1, true, (now - last) / 1_000);
      last = now;
      frame = requestAnimationFrame(drawVeil);
    };
    frame = requestAnimationFrame(drawVeil);
    return () => cancelAnimationFrame(frame);
  }, [store]);
  return null;
};

const RACE_POINTS = [
  [PLAYER, 2_500n],
  ["0x222", 4_000n],
  ["0x333", 1_000n],
] as const;

const HELD_HYPERSTRUCTURE = 60;
const OPEN_HYPERSTRUCTURE = 61;
const PAID_UNTIL = 250;
const POINTS_TO_WIN = 5_000n;

const pointsRace = (store: NativeFactStore): unknown[] => {
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  return [
    ...RACE_POINTS.map(([player, points], index) => ({
      model: "BlitzPoints",
      key: `0xb9${index}`,
      value: { game_id: 1, player, points: String(points * BigInt(VICTORY_POINTS_MULTIPLIER)) },
    })),
    {
      model: "Structure",
      key: "0xb960",
      value: {
        ...realm,
        entity_id: HELD_HYPERSTRUCTURE,
        owner: PLAYER,
        base: { ...realm.base, category: StructureType.Hyperstructure },
      },
    },
    {
      model: "TileOccupancy",
      key: "0xb961",
      value: {
        game_id: 1,
        alt: false,
        col: 44,
        row: 40,
        entity_id: HELD_HYPERSTRUCTURE,
        category: TileOccupier.Hyperstructure,
        is_structure: true,
      },
    },
    {
      model: "Structure",
      key: "0xb963",
      value: {
        ...realm,
        entity_id: OPEN_HYPERSTRUCTURE,
        owner: "0x0",
        base: { ...realm.base, category: StructureType.Hyperstructure },
      },
    },
    {
      model: "TileOccupancy",
      key: "0xb964",
      value: {
        game_id: 1,
        alt: false,
        col: 48,
        row: 44,
        entity_id: OPEN_HYPERSTRUCTURE,
        category: TileOccupier.Hyperstructure,
        is_structure: true,
      },
    },
    {
      model: "HyperstructurePaid",
      key: "0xb962",
      value: { game_id: 1, entity_id: HELD_HYPERSTRUCTURE, until: String(PAID_UNTIL) },
    },
    {
      model: "BlitzRules",
      key: "0xb965",
      value: { game_id: 1, points_to_win: String(POINTS_TO_WIN * BigInt(VICTORY_POINTS_MULTIPLIER)) },
    },
  ];
};

/**
 * The lab realm stocked with the building inputs it lacks, 50,000 of each (it holds wheat already), so the build order's
 * next steps can be taken.
 */
const STOCKED = [ResourcesIds.Wood, ResourcesIds.Stone, ResourcesIds.Coal, ResourcesIds.Copper, ResourcesIds.Labor];

const stockedRealm = (): unknown[] =>
  STOCKED.map((resource) => ({
    model: "ResourceBalance",
    key: `0xb5${resource}`,
    value: {
      game_id: 1,
      entity_id: 7,
      resource_type: resource,
      balance: String(50_000n * RESOURCE_PRECISION_BIGINT),
    },
  }));

/**
 * The lab player entered the game and lost the lab realm to a rival, and still holds a Hyperstructure: the HUD says
 * they are out.
 */
const lastRealmLost = (store: NativeFactStore): unknown[] => {
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  return [
    { model: "PlayerEntry", key: "0xe1", value: { game_id: 1, owner: PLAYER, player: PLAYER } },
    { model: "Structure", key: "0x7", value: { ...realm, owner: "0x222" } },
    {
      model: "Structure",
      key: "0x50",
      value: {
        ...realm,
        entity_id: 50,
        owner: PLAYER,
        base: { ...realm.base, category: StructureType.Hyperstructure },
      },
    },
    {
      model: "TileOccupancy",
      key: "0x51",
      value: {
        game_id: 1,
        alt: false,
        col: 40,
        row: 40,
        entity_id: 50,
        category: TileOccupier.Hyperstructure,
        is_structure: true,
      },
    },
  ];
};

/** The lab realm's army out today: beside the realm's site, 5,000 Knights, 90 stamina, and 260 XP, which buys a tier. */
export const LAB_ARMY_ID = 90;

const LAB_ARMY_STAMINA = "90";
const LAB_ARMY_COUNT = String(5_000n * RESOURCE_PRECISION_BIGINT);
const TIRED_STAMINA = "5";

export const labArmyOut = (store: NativeFactStore, stamina = LAB_ARMY_STAMINA): unknown[] => {
  const site = structureMapPosition(store, store.require("Structure", { game_id: 1, entity_id: 7 }));
  if (!site) throw new Error("The lab realm has no site today");
  return [
    { model: "ArmyDay", key: "0x9ad", value: { game_id: 1, explorer_id: LAB_ARMY_ID, day: "0" } },
    {
      model: "ExplorerTroops",
      key: "0x9a0",
      value: {
        game_id: 1,
        explorer_id: LAB_ARMY_ID,
        owner: 7,
        troops: {
          ...ROW_SET.expected.value.troops,
          count: LAB_ARMY_COUNT,
          stamina: { Inline: { amount: stamina, settled_at: "350000", remainder: "0" } },
        },
      },
    },
    {
      model: "TileOccupancy",
      key: "0x9a1",
      value: {
        game_id: 1,
        alt: false,
        col: site.x + 1,
        row: site.y,
        entity_id: LAB_ARMY_ID,
        category: 15,
        is_structure: false,
      },
    },
    { model: "ArmyProgress", key: "0x9a2", value: { ...LAB_PROGRESS, explorer_id: LAB_ARMY_ID } },
  ];
};

const LAB_ARMY_SLOT = { game_id: 1, structure_id: 7, slot: 0 };

const labArmyInRealmSlot = (store: NativeFactStore): unknown[] => [
  ...labArmyOut(store),
  {
    model: "ExplorerTroops",
    key: "0x9a0",
    value: {
      game_id: 1,
      explorer_id: LAB_ARMY_ID,
      owner: LAB_ARMY_SLOT.structure_id,
      troops: { ...ROW_SET.expected.value.troops, count: LAB_ARMY_COUNT, stamina: { Slot: LAB_ARMY_SLOT.slot } },
    },
  },
  {
    model: "RealmSlot",
    key: store.wireKeyOf("RealmSlot", LAB_ARMY_SLOT)!,
    value: {
      ...store.require("RealmSlot", LAB_ARMY_SLOT),
      explorer_id: LAB_ARMY_ID,
      stamina: { amount: LAB_ARMY_STAMINA, settled_at: "350000", remainder: "0" },
      day: "0",
      refills: 0,
    },
  },
];

/** An enemy army of 3,000 beside the lab army, sent out by an enemy realm. */
const ENEMY_ARMY_ID = 91;
const ENEMY_REALM_ID = 8;

const enemyArmyBeside = (store: NativeFactStore): unknown[] => {
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const site = structureMapPosition(store, realm)!;
  return [
    { model: "Structure", key: "0x9b0", value: { ...realm, entity_id: ENEMY_REALM_ID, owner: ENEMY } },
    { model: "ArmyDay", key: "0x9bd", value: { game_id: 1, explorer_id: ENEMY_ARMY_ID, day: "0" } },
    { model: "ArmyProgress", key: "0x9b3", value: { ...LAB_PROGRESS, explorer_id: ENEMY_ARMY_ID } },
    {
      model: "ExplorerTroops",
      key: "0x9b1",
      value: {
        game_id: 1,
        explorer_id: ENEMY_ARMY_ID,
        owner: ENEMY_REALM_ID,
        troops: {
          ...ROW_SET.expected.value.troops,
          count: String(3_000n * RESOURCE_PRECISION_BIGINT),
          stamina: { Inline: { amount: "90", settled_at: "350000", remainder: "0" } },
        },
      },
    },
    {
      model: "TileOccupancy",
      key: "0x9b2",
      value: {
        game_id: 1,
        alt: false,
        col: site.x + 2,
        row: site.y,
        entity_id: ENEMY_ARMY_ID,
        category: 15,
        is_structure: false,
      },
    },
  ];
};
const ENEMY = "0xe1";

/**
 * The lab army's attack on the enemy army, opened as the map opens it: the forecast surface over the HUD. Leaving the
 * view takes that surface away, and only that one: a surface opened after it stays.
 */
const AttackForecast = ({ store }: { store: NativeFactStore }) => {
  useEffect(() => {
    const site = structureMapPosition(store, store.require("Structure", { game_id: 1, entity_id: 7 }))!;
    const on = (id: number, col: number) => ({ id, hex: { x: col, y: site.y }, alt: false });
    usePopoverStore.getState().openSurface({
      id: "quick-attack",
      content: (
        <QuickAttackPreview
          attacker={{ type: ActorType.Explorer, ...on(LAB_ARMY_ID, site.x + 1) }}
          target={{ type: ActorType.Explorer, ...on(ENEMY_ARMY_ID, site.x + 2) }}
        />
      ),
    });
    const opened = usePopoverStore.getState().surface;
    return () => usePopoverStore.setState((now) => (now.surface === opened ? { openId: null, surface: null } : now));
  }, [store]);
  return null;
};

const LAB_PROGRESS = {
  game_id: 1,
  logistics: 1,
  oath_slots: nativeResearchConstants.OATH_SLOTS_FIRST,
  oaths: 0,
  oath_pick: 0,
};

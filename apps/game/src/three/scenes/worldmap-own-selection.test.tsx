import { onArmyPickedOnMap } from "./worldmap-army-pick";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/utils/can-issue-orders", async (original) => ({
  ...(await original<typeof import("@/utils/can-issue-orders")>()),
  canIssueOrders: () => true,
  refusedBeforePlay: () => false,
}));

const { ActionPaths, ActionType, configManager, Position } = await import("@bibliothecadao/eternum");
const { useAccountStore } = await import("@/hooks/store/use-account-store");
const { useUIStore } = await import("@/hooks/store/use-ui-store");
const { default: WorldmapScene } = await import("./worldmap");

const VIEWER = 0x111n;
const RIVAL = 0x999n;
const ARMY = 7;
const ARMY_HEX = { col: 4, row: 5 };
const TARGET = { col: 5, row: 5 };

const screen = (desktop: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: desktop && query.includes("min-width"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

const contract = (hex: { col: number; row: number }) => {
  const at = Position.fromNormalized({ x: hex.col, y: hex.row }).getContract();
  return { col: at.x, row: at.y };
};

type Tile = {
  army?: { id: number; owner: bigint };
  structure?: { id: number; owner: bigint };
  ownSupplyPost?: number;
  siteCard?: boolean;
};

const clickOn = (target: Tile) => {
  const selections: unknown[] = [];
  const armies: unknown[] = [];
  const attacks: unknown[] = [];
  const cleared: number[] = [];
  const tiles = new Map<string, Tile>([
    [ActionPaths.posKey(ARMY_HEX), { army: { id: ARMY, owner: VIEWER } }],
    [ActionPaths.posKey(TARGET), target],
  ]);
  const at = (hex: { col: number; row: number }) => tiles.get(ActionPaths.posKey(hex)) ?? {};
  const scene = Object.assign(Object.create(WorldmapScene.prototype), {
    orderRefusals: new Map(),
    game: { store: { get: () => undefined } },
    worldSpatialProjection: { getArmy: () => ({}), getStructuresAtHex: () => [] },
    pointerOrderTip: { take: () => {}, refresh: () => {}, dropRefusal: () => {} },
    interactionAdapter: {
      selectHex: () => useUIStore.getState().selectOnMap({ kind: "hex", hex: contract(TARGET) }),
    },
    state: {
      selectOnMap: (intent: unknown) => selections.push(intent),
      updateEntityActionHoveredHex: () => {},
    },
    isFrontierHud: () => true,
    queuesNextOrder: () => false,
    getHexagonEntity: (hex: { col: number; row: number }) => ({ army: at(hex).army, structure: at(hex).structure }),
    ownSupplyPostAt: (hex: { col: number; row: number }) => at(hex).ownSupplyPost ?? null,
    hasSiteCardAt: (hex: { col: number; row: number }) => at(hex).siteCard === true,
    isArmysSpire: () => false,
    isStandingExpeditionSite: () => false,
    getOwnArmyOrderedTo: () => undefined,
    logInteractionDebug: () => {},
    getInteractionDebugSnapshot: () => ({}),
    onArmySelection: (entityId: number) => armies.push(entityId),
    onArmyAttack: (_path: unknown, entityId: number) => attacks.push(entityId),
    onStructureSelection: (entityId: number) => selections.push({ kind: "structure", entityId }),
    clearEntitySelection: () => cleared.push(1),
  }) as { onHexagonClick: (hex: { col: number; row: number }) => void };
  const told: number[] = [];
  const stopListening = onArmyPickedOnMap((entityId) => told.push(entityId));
  scene.onHexagonClick(TARGET);
  stopListening();
  return { selections, armies, attacks, cleared, told };
};

const armyKeptForTarget = () => ({ kind: "army", entityId: ARMY, tile: contract(TARGET) });

describe.each([
  ["a desktop", true],
  ["a phone", false],
])("on %s, with nothing selected, a click on", (_, desktop) => {
  beforeEach(() => {
    vi.spyOn(configManager, "getMapCenter").mockReturnValue(2147483646);
    screen(desktop);
    useAccountStore.setState({ account: { address: `0x${VIEWER.toString(16)}` } } as never);
    useUIStore.setState((state) => ({
      entityActions: { ...state.entityActions, selectedEntityId: null, actionPaths: new Map(), hoveredHex: null },
    }));
  });
  afterEach(() => {
    useAccountStore.setState({ account: null });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ["their own army selects that army", { army: { id: 9, owner: VIEWER } }, [[], [9], []]],
    [
      "their own realm selects the realm",
      { structure: { id: 21, owner: VIEWER } },
      [[{ kind: "structure", entityId: 21 }], [], []],
    ],
    [
      "their own supply post selects the post",
      { structure: { id: 30, owner: RIVAL }, ownSupplyPost: 30 },
      [[{ kind: "structure", entityId: 30 }], [], []],
    ],
    [
      "their own army standing on their post selects the army",
      { army: { id: 9, owner: VIEWER }, structure: { id: 30, owner: RIVAL }, ownSupplyPost: 30 },
      [[], [9], []],
    ],
    ["a rival's army selects nothing", { army: { id: 8, owner: RIVAL } }, [[], [], [1]]],
    ["a rival's structure selects nothing", { structure: { id: 40, owner: RIVAL } }, [[], [], [1]]],
    ["bare ground selects nothing", {}, [[], [], [1]]],
  ] as const)("%s", (_, tile, selected) => {
    const { selections, armies, cleared } = clickOn(tile);
    expect([selections, armies, cleared]).toEqual(selected);
  });

  it("their own army opens details immediately only on desktop", () => {
    expect(clickOn({ army: { id: 9, owner: VIEWER } }).told).toEqual(desktop ? [9] : []);
    expect(clickOn({ army: { id: 8, owner: RIVAL } }).told).toEqual([]);
  });
});

describe.each([
  ["a desktop", true],
  ["a phone", false],
])("on %s, with an army selected, a click on", (_, desktop) => {
  beforeEach(() => {
    vi.spyOn(configManager, "getMapCenter").mockReturnValue(2147483646);
    screen(desktop);
    useAccountStore.setState({ account: { address: `0x${VIEWER.toString(16)}` } } as never);
    useUIStore.setState((state) => ({
      entityActions: { ...state.entityActions, selectedEntityId: ARMY, actionPaths: new Map(), hoveredHex: null },
    }));
  });
  afterEach(() => {
    useAccountStore.setState({ account: null });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("the selected army opens details after its tile was dismissed", () => {
    useUIStore.getState().selectOnMap({ kind: "army", entityId: ARMY, tile: null });
    expect(clickOn({ army: { id: ARMY, owner: VIEWER } }).told).toEqual([ARMY]);
  });

  it("a different army follows the first press rule", () => {
    expect(clickOn({ army: { id: 9, owner: VIEWER } }).told).toEqual(desktop ? [9] : []);
  });

  it("the player's own supply post selects the post and opens its panel, letting the army go", () => {
    const { selections, armies } = clickOn({
      structure: { id: 30, owner: RIVAL },
      ownSupplyPost: 30,
      siteCard: true,
    });
    expect([selections, armies]).toEqual([[{ kind: "structure", entityId: 30 }], []]);
  });

  it("the player's own realm selects the realm", () => {
    const { selections, armies } = clickOn({ structure: { id: 21, owner: VIEWER } });
    expect([selections, armies]).toEqual([[{ kind: "structure", entityId: 21 }], []]);
  });

  it("another of the player's armies selects that army", () => {
    const { selections, armies } = clickOn({ army: { id: 9, owner: VIEWER } });
    expect([selections, armies]).toEqual([[], [9]]);
  });

  it("a Deep site keeps the army and opens the site's card for it", () => {
    const { selections, armies } = clickOn({ structure: { id: 40, owner: RIVAL }, siteCard: true });
    expect([selections, armies]).toEqual([[armyKeptForTarget()], []]);
  });
});

describe("on a desktop, with an army selected, a click on", () => {
  beforeEach(() => {
    vi.spyOn(configManager, "getMapCenter").mockReturnValue(2147483646);
    screen(true);
    useAccountStore.setState({ account: { address: `0x${VIEWER.toString(16)}` } } as never);
    useUIStore.setState((state) => ({
      entityActions: { ...state.entityActions, selectedEntityId: ARMY, actionPaths: new Map(), hoveredHex: null },
    }));
  });
  afterEach(() => {
    useAccountStore.setState({ account: null });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("a rival's army the army can attack is that army's attack", () => {
    useUIStore.setState((state) => ({
      entityActions: {
        ...state.entityActions,
        actionPaths: new Map([
          [
            ActionPaths.posKey(TARGET, true),
            [
              { hex: ARMY_HEX, actionType: ActionType.Move },
              { hex: TARGET, actionType: ActionType.Attack, staminaCost: 20 },
            ],
          ],
        ]),
      },
    }));
    const { selections, armies, attacks } = clickOn({ army: { id: 8, owner: RIVAL } });
    expect([selections, armies, attacks]).toEqual([[], [], [ARMY]]);
  });

  it("a rival's supply post keeps the army and opens that tile's card for it", () => {
    const { selections, armies } = clickOn({ structure: { id: 31, owner: RIVAL }, siteCard: true });
    expect([selections, armies]).toEqual([[armyKeptForTarget()], []]);
  });

  it("bare ground lets the army go", () => {
    const { selections, armies, cleared } = clickOn({});
    expect([selections, armies, cleared]).toEqual([[], [], [1]]);
  });
});

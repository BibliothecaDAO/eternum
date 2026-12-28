// @vitest-environment jsdom
import { Raycaster } from "three";
import { afterEach, expect, it, vi } from "vitest";

const { useUIStore } = await import("@/hooks/store/use-ui-store");
const { configManager, setBlockTimestampSource } = await import("@bibliothecadao/eternum");
const { useAccountStore } = await import("@/hooks/store/use-account-store");
const { LeftView } = await import("@/types");
const petOrders = await import("@/sync/waiting-pet");
const { default: HexceptionScene } = await import("./hexception");

/** The realm the board draws in these tests, whatever realm the session holds. */
const SHOWN_REALM = 8;

/**
 * The realm view's click as the scene answers it, the store's own building selection behind it, over a board of
 * open plots.
 */
const realmView = (held: number[] = [], pet?: bigint) =>
  Object.assign(Object.create(HexceptionScene.prototype), {
    state: useUIStore.getState(),
    shownRealmId: SHOWN_REALM,
    raycaster: new Raycaster(),
    walkers: { pets: { underPointer: () => pet, refused: vi.fn() } },
    tileManager: { isHexOccupied: () => false },
    playerStructures: held.map((entityId) => ({ entityId })),
    mode: { ui: { showBuildMenus: true } },
  }) as {
    walkers: { pets: { refused: ReturnType<typeof vi.fn> } };
    onHexagonClick: (hex: { col: number; row: number } | null) => Promise<void>;
  };

const OPEN_PLOT = { col: 9, row: 12 };

afterEach(() => {
  useUIStore.getState().setSelectedBuildingHex(null);
  useUIStore.setState({ isSpectating: false, structureEntityId: 0, leftNavigationView: LeftView.None });
  useAccountStore.setState({ account: null });
  setBlockTimestampSource(null);
  vi.restoreAllMocks();
});

// Owner, 27 October 2026: "empty ground lets go"; audit 10-27: the realm view's building card stayed.
it("lets go of the building or plot tapped before when the click lands on empty ground", async () => {
  useUIStore.getState().setSelectedBuildingHex({ structureId: 7, innerCol: 10, innerRow: 11 });
  await realmView().onHexagonClick(null);
  expect(useUIStore.getState().selectedBuildingHex).toBeNull();
});

// Owner, 28 October 2026, visiting another realm: "the selected panel doesnt match the actual building (hover is
// right)". The hover reads the board's realm; a tap names that realm too, never the one the session holds since.
it("names the realm the board draws in the plot a player taps", async () => {
  vi.spyOn(configManager, "isGameOver").mockReturnValue(false);
  useUIStore.setState({ structureEntityId: 7, isSpectating: false });
  await realmView().onHexagonClick(OPEN_PLOT);
  expect(useUIStore.getState().selectedBuildingHex).toEqual({
    structureId: SHOWN_REALM,
    innerCol: OPEN_PLOT.col,
    innerRow: OPEN_PLOT.row,
  });
});

// Owner, 28 October 2026: "I shouldnt be able to click on the open tiles we're not building on their land".
it("treats an open plot as empty ground for a viewer, letting go of what was tapped", async () => {
  useUIStore.setState({ structureEntityId: SHOWN_REALM, isSpectating: true });
  useUIStore.getState().setSelectedBuildingHex({ structureId: SHOWN_REALM, innerCol: 10, innerRow: 11 });
  await realmView().onHexagonClick(OPEN_PLOT);
  expect(useUIStore.getState().selectedBuildingHex).toBeNull();
});

it.each([
  ["opens the base on a plot of the player's own realm", [SHOWN_REALM], "ConstructionView"],
  ["opens only the card on a plot of a realm another player holds", [], "EntityView"],
] as const)("%s", async (_, held, view) => {
  vi.spyOn(configManager, "isGameOver").mockReturnValue(false);
  vi.spyOn(configManager, "getDevModeConfig").mockReturnValue({ dev_mode_on: true } as never);
  setBlockTimestampSource(() => 0);
  useAccountStore.setState({ account: { address: "0x1" } as never });
  await realmView([...held]).onHexagonClick(OPEN_PLOT);
  expect(useUIStore.getState().leftNavigationView).toBe(LeftView[view]);
});

it("sends the pet under the pointer only for the owner and looks toward offered land when full", async () => {
  vi.spyOn(configManager, "isGameOver").mockReturnValue(false);
  vi.spyOn(configManager, "getDevModeConfig").mockReturnValue({ dev_mode_on: true } as never);
  setBlockTimestampSource(() => 0);
  useAccountStore.setState({ account: { address: "0x1" } as never });
  const press = vi.spyOn(petOrders, "pressWaitingPet").mockReturnValue({ sent: false, plot: OPEN_PLOT });
  await realmView([], 81n).onHexagonClick(OPEN_PLOT);
  expect(press).not.toHaveBeenCalled();
  useUIStore.getState().setSelectedBuildingHex(null);
  const own = realmView([SHOWN_REALM], 81n);
  await own.onHexagonClick(OPEN_PLOT);
  expect(press).toHaveBeenCalledExactlyOnceWith(81n);
  expect(own.walkers.pets.refused).toHaveBeenCalledExactlyOnceWith(OPEN_PLOT);
  expect(useUIStore.getState().selectedBuildingHex).toBeNull();
});

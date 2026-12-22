import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { getBuildingQuantity } from "@bibliothecadao/eternum";
import { BUILDINGS_CENTER, BuildingType, getNeighborHexes } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import { chainOf, keyedAsHeldOnChain, type LabCommand } from "@/testing/frontier/facts";
import { upkeepScenario } from "./upkeep-scenario";

const ARMY = { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) };

/** The army's bar as the contract keeps a Frontier army's: in its home's army slot. */
const slotBar = (chain: ReturnType<typeof chainOf>) =>
  [...chain.entries("RealmSlot")].find(([, row]) => row.explorer_id === BigInt(SPIRE_ARMY))![1].stamina.amount;

it("keeps the army's bar in its slot, as an army with progress always is on chain", () => {
  const chain = chainOf(upkeepScenario());
  expect(chain.require("ExplorerTroops", ARMY).troops.stamina).toEqual({ Slot: 0 });
  expect(slotBar(chain)).toBe(40n);
});

it("counts one building less for each one demolished, a nature place as a Farm", () => {
  const scenario = upkeepScenario();
  const chain = chainOf(scenario);
  const [col, row] = BUILDINGS_CENTER as [number, number];
  const isFree = (plot: { col: number; row: number }) =>
    ![...chain.inGame("Building", 1)].some((held) => held.inner_col === plot.col && held.inner_row === plot.row);
  const send = (kind: string, felts: readonly number[]) => {
    const command: LabCommand = { kind, fields: {}, span: ["0", "7", ...felts.map(String)] };
    const answered = scenario.answer(command, chain, scenario.startsAt).map(keyedAsHeldOnChain);
    chain.applyFacts(answered as never);
    return answered.find(({ model }) => model === "Building")!;
  };
  const open = getNeighborHexes(col, row)
    .map((plot) => getNeighborHexes(plot.col, plot.row).find(({ direction }) => direction === plot.direction)!)
    .find(isFree)!;
  for (const category of [BuildingType.ResourceWheat, BuildingType.Pond]) {
    const before = getBuildingQuantity(7, category, chain);
    const placed = send("CreateBuilding", [2, open.direction, open.direction, category, 1]);
    expect(getBuildingQuantity(7, category, chain)).toBe(before + 1);
    expect(send("DestroyBuilding", [0, open.col, open.row])).toEqual({ ...placed, value: null });
    expect(getBuildingQuantity(7, category, chain)).toBe(before);
    expect(isFree(open)).toBe(true);
  }
});

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The game applies what is sent: the send's outcome stands in for the shard's answer.
vi.mock("@/sync/action-outcome", async (original) => ({
  ...(await original<typeof import("@/sync/action-outcome")>()),
  untilApplied: async (sent: Promise<unknown>) => {
    await sent;
    return "0x1";
  },
}));

import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { setBlockTimestampSource } from "@bibliothecadao/eternum";
import { getDirectionBetweenAdjacentHexes, getNeighborHexes, TileOccupier } from "@bibliothecadao/types";

import { TRANSFER_TROOPS } from "@/ui/design-system/kit/words";
import { transferArmies, transferTrainedArmies } from "./transfer-fixture";
import { toast } from "@/ui/features/event-feed/notify";
import { TransferTroopsSheet, useSelectedTransfer } from "./transfer-troops";

const PRECISION = 1_000_000_000n;
/** The fixture's army (explorer 201, 1,498 knights) stands at (41, 12); its realm's second army stands beside it. */
const PICKED = { col: 41, row: 12 };
const TAPPED = getNeighborHexes(PICKED.col, PICKED.row)[0]!;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  useAccountStore.setState({ account: { address: "0x111" } as never });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useUIStore.getState().selectOnMap(null);
  setBlockTimestampSource(null);
  vi.restoreAllMocks();
});

/** The realm's second army, 300 knights of the first's kind (or of another tier), on the tile beside it. */
const twoArmies = ({ tier = "T1" }: { tier?: string } = {}) => {
  const store = transferArmies(0, 1);
  const first = store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
  const wire = (value: unknown) =>
    JSON.parse(JSON.stringify(value, (_, field) => (typeof field === "bigint" ? field.toString() : field)));
  store.applyFacts([
    {
      model: "ExplorerTroops",
      key: "0x74",
      value: wire({ ...first, troops: { ...first.troops, count: 1498n * PRECISION } }),
    },
    {
      model: "ExplorerTroops",
      key: "0x92",
      value: wire({
        ...first,
        explorer_id: 202,
        troops: { ...first.troops, stamina: { Slot: 1 }, tier, count: 300n * PRECISION },
      }),
    },
    {
      model: "TileOccupancy",
      key: "0x93",
      value: {
        game_id: 1,
        alt: false,
        col: TAPPED.col,
        row: TAPPED.row,
        entity_id: 202,
        category: TileOccupier.ExplorerKnightT1,
        is_structure: false,
      },
    },
  ] as never);
  return store;
};

/** The selection's transfer card, as the HUD draws it for the realm. */
const Card = ({ realm, onClose }: { realm: never; onClose: () => void }) => {
  const pair = useSelectedTransfer(realm);
  return pair && <TransferTroopsSheet realm={realm} pair={pair} onClose={onClose} />;
};

/**
 * The player picked army 201 and tapped the army beside it: the map acts on that tile with 201 (its Help order). Or,
 * picking the other way, army 202 acting on 201's tile.
 */
const render = (store: ReturnType<typeof twoArmies>, { picked = 201 }: { picked?: 201 | 202 } = {}) => {
  const swap = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
  const close = vi.fn();
  useUIStore.getState().selectOnMap({ kind: "army", entityId: picked, tile: picked === 201 ? TAPPED : PICKED });
  act(() =>
    root.render(
      <GameProvider
        value={{ store, systemCalls: { explorer_explorer_swap: swap } } as never}
        account={{ address: "0x111" } as never}
      >
        <Card realm={store.require("Structure", { game_id: 1, entity_id: 7 }) as never} onClose={close} />
      </GameProvider>,
    ),
  );
  return { swap, close };
};

const button = (text: string | RegExp) =>
  [...host.querySelectorAll<HTMLButtonElement>("button")].find((each) =>
    typeof text === "string" ? each.textContent === text : text.test(each.textContent ?? ""),
  );
const slider = () => host.querySelector<HTMLInputElement>('input[type="range"]')!;
/** The amount box: how many the picked army sends, as the player types it. */
const typed = () => host.querySelector<HTMLInputElement>('input[aria-label^="Troops "]')!;
/** The slider dragged to `sent`, as a player drags it. */
const slide = (sent: number) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(slider(), String(sent));
  act(() => slider().dispatchEvent(new Event("input", { bubbles: true })));
};
/** The amount the control holds, read from both its box and its slider, which must agree. */
const amount = () => {
  expect(slider().value).toBe(typed().value.replaceAll(",", ""));
  return typed().value;
};
/** Each army’s total XP now and after, read from its labelled group. */
/** The two armies as the card shows them: name, then what each holds after. */
const sides = () =>
  [...host.querySelectorAll(".text-hud-strong")].map((name) => [
    name.textContent,
    name.parentElement!.querySelector(".text-hud-title")!.textContent,
  ]);

const LOSS_NOTICE = /will lose its Logistics, Oath slots, and Oaths\./;
const CONFIRM_MERGE = /^Confirm merge /;

const withOaths = (store: ReturnType<typeof transferArmies>, source: number, target: number) => {
  for (const [id, oath_slots] of [
    [201, source],
    [202, target],
  ] as const)
    store.applyFacts([
      {
        model: "ArmyProgress",
        key: `0xf${id}2`,
        value: { ...store.require("ArmyProgress", { game_id: 1, explorer_id: id }), oath_slots },
      },
    ]);
  return store;
};

it("confirms the loss of stronger Logistics in a 500 into 1,500 merge", async () => {
  const { swap, close } = render(transferTrainedArmies());
  expect(sides()).toEqual([
    ["500 Knights", "0"],
    ["1,500 Knights", "2,000"],
  ]);
  expect(amount()).toBe("500");
  expect(host.textContent).toContain("5/240");
  expect(host.textContent).toContain("15/210→5");
  expect(host.textContent).toContain(TRANSFER_TROOPS.losesProgress("500 Knights"));
  expect(host.querySelector("s")).toBeNull();
  await act(async () => button("Merge into 1,500 Knights")!.click());
  expect(swap).not.toHaveBeenCalled();
  await act(async () => button(TRANSFER_TROOPS.confirmMerge("1,500 Knights"))!.click());
  expect(swap).toHaveBeenCalledWith(
    expect.objectContaining({
      from_explorer_id: 201,
      to_explorer_id: 202,
      count: 500 * Number(PRECISION),
    }),
  );
  expect(close).not.toHaveBeenCalled();
});

it.each([0, 499])("keeps both armies when the partial transfer sends %s troops", (sent) => {
  const { swap } = render(transferTrainedArmies());
  slide(sent);
  expect(amount()).toBe(String(sent));
  expect(host.textContent).not.toMatch(LOSS_NOTICE);
  expect(button(CONFIRM_MERGE)).toBeUndefined();
  expect(button(/^Merge into /)).toBeUndefined();
  expect(host.querySelector("s")).toBeNull();
  expect(swap).not.toHaveBeenCalled();
});

it("merges into the more trained army in one click when the map reverses the pair", async () => {
  const { swap } = render(transferTrainedArmies(), { picked: 202 });
  expect(host.textContent).not.toMatch(LOSS_NOTICE);
  await act(async () => button("Merge into 500 Knights")!.click());
  expect(button(CONFIRM_MERGE)).toBeUndefined();
  expect(swap).toHaveBeenCalledWith(
    expect.objectContaining({
      from_explorer_id: 202,
      to_explorer_id: 201,
      count: 1500 * Number(PRECISION),
    }),
  );
});

it("opens at all the tapped army can take, and sends the amount the player slides", async () => {
  const store = twoArmies();
  const first = store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
  store.applyFacts([
    {
      model: "ExplorerTroops",
      key: "0x74",
      value: JSON.parse(
        JSON.stringify({ ...first, troops: { ...first.troops, count: 2998n * PRECISION } }, (_, field) =>
          typeof field === "bigint" ? field.toString() : field,
        ),
      ),
    },
  ]);
  const { swap, close } = render(store);
  const [[picked], [tapped]] = sides() as [string, string][];
  expect(sides()).toEqual([
    [picked, "298"],
    [tapped, "3,000"],
  ]);
  expect(amount()).toBe("2,700");
  expect(button(`Move 2,700 to ${tapped}`)).toBeDefined();
  expect(host.textContent).toContain(TRANSFER_TROOPS.cap(3000));

  slide(599);
  expect(amount()).toBe("599");
  expect(sides()).toEqual([
    [picked, "2,399"],
    [tapped, "899"],
  ]);
  await act(async () => button(`Move 599 to ${tapped}`)!.click());
  expect(swap).toHaveBeenCalledWith(
    expect.objectContaining({
      from_explorer_id: 201,
      to_explorer_id: 202,
      to_explorer_direction: getDirectionBetweenAdjacentHexes(PICKED, TAPPED),
      count: Number(599n * PRECISION),
    }),
  );
  expect(close).not.toHaveBeenCalled();
});

it("sends the way the map chose: picking the other army sends from it, and all empties it", async () => {
  const store = twoArmies();
  // The picked army a scout of 200: everything the tapped army holds fits in it.
  const first = store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
  store.applyFacts([
    {
      model: "ExplorerTroops",
      key: "0x74",
      value: JSON.parse(
        JSON.stringify({ ...first, troops: { ...first.troops, count: 200n * PRECISION } }, (_, field) =>
          typeof field === "bigint" ? field.toString() : field,
        ),
      ),
    },
  ] as never);
  // The player picks the 300 and taps the scout: all 300 go into it.
  const { swap } = render(store, { picked: 202 });
  const [[picked], [tapped]] = sides() as [string, string][];
  expect(amount()).toBe("300");
  expect(sides()).toEqual([
    [picked, "0"],
    [tapped, "500"],
  ]);
  await act(async () => button(`Merge into ${tapped}`)!.click());
  if (button(/^Confirm merge /)) await act(async () => button(/^Confirm merge /)!.click());
  expect(swap).toHaveBeenCalledWith(
    expect.objectContaining({
      from_explorer_id: 202,
      to_explorer_id: 201,
      to_explorer_direction: getDirectionBetweenAdjacentHexes(TAPPED, PICKED),
      count: Number(300n * PRECISION),
    }),
  );
});

it("offers nothing to send between armies of different tiers, and says why", () => {
  const { swap } = render(twoArmies({ tier: "T2" }));
  expect(host.textContent).toContain("hold different troops");
  expect(button(/^Move /)).toBeUndefined();
  expect(swap).not.toHaveBeenCalled();
});

it("is no card for an army acting on a tile with none of the realm's armies on it", () => {
  const store = twoArmies();
  useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: { col: 0, row: 0 } });
  act(() =>
    root.render(
      <GameProvider value={{ store, systemCalls: {} } as never} account={{ address: "0x111" } as never}>
        <Card realm={store.require("Structure", { game_id: 1, entity_id: 7 }) as never} onClose={() => undefined} />
      </GameProvider>,
    ),
  );
  expect(host.querySelector("[data-kit-sheet]")).toBeNull();
});

it("starts the amount again from the armies' new troops when they change while it is open, and sends only what one holds", async () => {
  const store = twoArmies();
  const { swap } = render(store);
  const [, [tapped]] = sides() as [string, string][];
  slide(599);
  expect(button(`Move 599 to ${tapped}`)).toBeDefined();

  // A fight and an order land while the card is open: each army now holds 100.
  const now = (id: number) => store.require("ExplorerTroops", { game_id: 1, explorer_id: id });
  const wire = (value: unknown) =>
    JSON.parse(JSON.stringify(value, (_, field) => (typeof field === "bigint" ? field.toString() : field)));
  act(() =>
    store.applyFacts([
      {
        model: "ExplorerTroops",
        key: "0x74",
        value: wire({ ...now(201), troops: { ...now(201).troops, count: 100n * PRECISION } }),
      },
      {
        model: "ExplorerTroops",
        key: "0x92",
        value: wire({ ...now(202), troops: { ...now(202).troops, count: 100n * PRECISION } }),
      },
    ] as never),
  );

  expect(host.textContent).toContain(TRANSFER_TROOPS.changed);
  expect(amount()).toBe("100");
  // Again a merge into the army tapped, over the new counts: never a count below none.
  expect(sides()).toEqual([
    ["100 Knights (1)", "0"],
    ["100 Knights (2)", "200"],
  ]);
  await act(async () => button("Merge into 100 Knights (2)")!.click());
  if (button(/^Confirm merge /)) await act(async () => button(/^Confirm merge /)!.click());
  expect(swap).toHaveBeenCalledOnce();
  expect(swap).toHaveBeenCalledWith(
    expect.objectContaining({ from_explorer_id: 201, to_explorer_id: 202, count: Number(100n * PRECISION) }),
  );
});

it("tells two armies of the same troops apart by their slot", () => {
  const store = twoArmies();
  const now = (id: number) => store.require("ExplorerTroops", { game_id: 1, explorer_id: id });
  const wire = (value: unknown) =>
    JSON.parse(JSON.stringify(value, (_, field) => (typeof field === "bigint" ? field.toString() : field)));
  store.applyFacts([
    {
      model: "ExplorerTroops",
      key: "0x74",
      value: wire({ ...now(201), troops: { ...now(201).troops, count: 300n * PRECISION } }),
    },
  ] as never);
  render(store);
  expect(sides().map(([name]) => name)).toEqual(["300 Knights (1)", "300 Knights (2)"]);
});

it.each([2, 3, 4])(
  "keeps the tapped army and its Logistics rank %s after confirming a stronger source is lost",
  async (tappedLogistics) => {
    const { swap } = render(transferArmies(5, tappedLogistics));
    expect(sides()).toEqual([
      ["600 Knights", "0"],
      ["500 Knights", "1,100"],
    ]);
    // Army 2 holds 100 stamina; the merge leaves it Army 1's 7.
    expect(host.textContent).toContain(`100/${180 + [0, 30, 60, 90, 120, 150][tappedLogistics]!}→7`);
    expect(swap).not.toHaveBeenCalled();
    await act(async () => button("Merge into 500 Knights")!.click());
    expect(button(TRANSFER_TROOPS.confirmMerge("500 Knights"))).toBeDefined();
    await act(async () => button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!.click());
    expect(swap).toHaveBeenCalledWith(
      expect.objectContaining({ from_explorer_id: 201, to_explorer_id: 202, count: 600 * Number(PRECISION) }),
    );
  },
);

it("confirms a full merge that loses only Oath slots, with equal Logistics, in two clicks", async () => {
  const { swap } = render(withOaths(transferArmies(1, 1), 3, 1));
  expect(host.textContent).toMatch(LOSS_NOTICE);
  await act(async () => button("Merge into 500 Knights")!.click());
  expect(swap).not.toHaveBeenCalled();
  await act(async () => button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!.click());
  expect(swap).toHaveBeenCalledOnce();
});

it("merges in one click, with no notice, when the source holds no more Oath slots or Logistics", async () => {
  const { swap } = render(withOaths(transferArmies(1, 1), 1, 3));
  expect(host.textContent).not.toMatch(LOSS_NOTICE);
  await act(async () => button("Merge into 500 Knights")!.click());
  expect(button(CONFIRM_MERGE)).toBeUndefined();
  expect(swap).toHaveBeenCalledOnce();
});

it("keeps partial transfers free of a merge's losses", async () => {
  const { swap } = render(transferArmies());
  slide(50);
  expect(amount()).toBe("50");
  expect(host.textContent).not.toMatch(LOSS_NOTICE);
  expect(button(CONFIRM_MERGE)).toBeUndefined();
  expect(host.textContent).not.toContain("→7");
  expect(sides()).toEqual([
    ["600 Knights", "550"],
    ["500 Knights", "550"],
  ]);
  await act(async () => button("Move 50 to 500 Knights")!.click());
  expect(swap).toHaveBeenCalledWith(expect.objectContaining({ count: 50 * Number(PRECISION) }));
});

it.each(["progress", "troops", "stamina", "position", "removed", "day"])(
  "refuses stale %s before signing, even before React renders the new facts",
  async (change) => {
    const store = transferArmies();
    const { swap, close } = render(store);
    const failed = vi.spyOn(toast, "failed").mockReturnValue("changed");
    const send = button("Merge into 500 Knights")!;
    const wire = (v: unknown) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x)));
    const changes = {
      progress: {
        model: "ArmyProgress",
        key: "0xf2022",
        value: wire({ ...store.require("ArmyProgress", { game_id: 1, explorer_id: 202 }), logistics: 3 }),
      },
      troops: {
        model: "ExplorerTroops",
        key: "0x92",
        value: wire({
          ...store.require("ExplorerTroops", { game_id: 1, explorer_id: 202 }),
          troops: {
            ...store.require("ExplorerTroops", { game_id: 1, explorer_id: 202 }).troops,
            count: 400n * PRECISION,
          },
        }),
      },
      stamina: {
        model: "ArmySlot",
        key: "0x9",
        value: wire({
          ...store.require("ArmySlot", { game_id: 1, structure_id: 7, epoch: 0n, slot: 0 }),
          stamina: { amount: "3", settled_at: "350", remainder: 0 },
        }),
      },
      position: { model: "TileOccupancy", key: "0x94", value: wire({ ...store.entityOccupancy(1, 202), col: 100 }) },
      removed: { model: "ExplorerTroops", key: "0x92", value: null },
    };
    await act(async () => {
      if (change === "day") {
        store.applyFacts([
          { model: "ExplorerTroops", key: "0x74", value: null },
          { model: "ExplorerTroops", key: "0x92", value: null },
        ]);
        store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 401 });
      } else if (change === "position")
        store.applyFacts([{ model: "TileOccupancy", key: "0x93", value: null }, changes.position] as never);
      else store.applyFacts([changes[change as keyof typeof changes]] as never);
      send.click();
    });
    expect(swap).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({ message: TRANSFER_TROOPS.stale }),
      TRANSFER_TROOPS.failed,
    );
  },
);

it.each(["0x74", "0x92"])("removes the selected transfer if either army disappears (%s)", (key) => {
  const store = transferArmies();
  const { swap } = render(store);
  expect(button("Merge into 500 Knights")).toBeDefined();
  act(() => store.applyFacts([{ model: "ExplorerTroops", key, value: null }]));
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  expect(swap).not.toHaveBeenCalled();
});

it("waits for both armies' progress instead of guessing the survivor", () => {
  const store = transferArmies();
  store.applyFacts([{ model: "ArmyProgress", key: "0xf2022", value: null }]);
  const { swap } = render(store);
  expect(host.textContent).toContain(TRANSFER_TROOPS.waiting);
  expect(button(/^Move /)!.disabled).toBe(true);
  expect(swap).not.toHaveBeenCalled();
});

it("asks before dissolving an army with a whole upgrade more progression, then sends the chosen direction", async () => {
  const { swap, close } = render(transferArmies(2, 0));
  await act(async () => button("Merge into 500 Knights")!.click());
  expect(swap).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(host.querySelector(".ui-notice")?.textContent).toContain(TRANSFER_TROOPS.losesProgress("600 Knights"));
  await act(async () => button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!.click());
  expect(swap).toHaveBeenCalledOnce();
  expect(swap).toHaveBeenCalledWith(
    expect.objectContaining({
      from_explorer_id: 201,
      to_explorer_id: 202,
      count: 600 * Number(PRECISION),
    }),
  );
  expect(close).not.toHaveBeenCalled();
});

it("clears confirmation when the amount changes, and lets the stronger army survive without it, picked the other way", async () => {
  const first = render(transferArmies(2, 0));
  await act(async () => button("Merge into 500 Knights")!.click());
  slide(50);
  expect(button(/^Confirm merge /)).toBeUndefined();
  slide(600);
  expect(button("Merge into 500 Knights")).toBeDefined();
  expect(first.swap).not.toHaveBeenCalled();
  // Picked the other way on the map, Army 2 goes into Army 1, which keeps its Logistics training: one click sends.
  const { swap } = render(transferArmies(2, 0), { picked: 202 });
  await act(async () => button("Merge into 600 Knights")!.click());
  expect(swap).toHaveBeenCalledOnce();
  expect(swap).toHaveBeenCalledWith(
    expect.objectContaining({
      from_explorer_id: 202,
      to_explorer_id: 201,
      count: 500 * Number(PRECISION),
    }),
  );
});

it("asks again after progress changes while a loss confirmation is open", async () => {
  const store = transferArmies(2, 0);
  const { swap } = render(store);
  await act(async () => button("Merge into 500 Knights")!.click());
  const before = store.require("ArmyProgress", { game_id: 1, explorer_id: 201 });
  act(() =>
    store.applyFacts([
      {
        model: "ArmyProgress",
        key: "0xf2012",
        value: {
          ...before,
          explorer_id: "201",
          logistics: 3,
          oath_slots: 1,
          oaths: 0,
          oath_pick: 0,
        },
      },
    ] as never),
  );
  expect(button(/^Confirm merge /)).toBeUndefined();
  await act(async () => button("Merge into 500 Knights")!.click());
  expect(swap).not.toHaveBeenCalled();
  await act(async () => button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!.click());
  expect(swap).toHaveBeenCalledOnce();
});

it("refuses facts arriving just before the final confirmation click", async () => {
  const store = transferArmies(2, 0);
  const { swap, close } = render(store);
  const failed = vi.spyOn(toast, "failed").mockReturnValue("changed");
  await act(async () => button("Merge into 500 Knights")!.click());
  const confirm = button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!;
  await act(async () => {
    const progress = store.require("ArmyProgress", { game_id: 1, explorer_id: 202 });
    store.applyFacts([
      {
        model: "ArmyProgress",
        key: "0xf2022",
        value: {
          ...progress,
          explorer_id: "202",
          logistics: 1,
          oath_slots: 1,
          oaths: 0,
          oath_pick: 0,
        },
      },
    ] as never);
    confirm.click();
  });
  expect(swap).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(failed).toHaveBeenCalledWith(
    expect.objectContaining({ message: TRANSFER_TROOPS.stale }),
    TRANSFER_TROOPS.failed,
  );
});

it("labels the amount's two ends, none and all the picked army holds, each taking it, and takes an amount typed in", async () => {
  const { swap } = render(transferArmies());
  // Army 1 sends none at the left end, all its 600 at the right, where the control opens; only Army 2's card says 1,100.
  const least = host.querySelector<HTMLButtonElement>('button[aria-label="Minimum 0"]')!;
  const most = host.querySelector<HTMLButtonElement>('button[aria-label="Maximum 600"]')!;
  expect(least.textContent).toBe("0");
  expect(most.textContent).toBe("600");
  expect(amount()).toBe("600");

  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(typed(), "1");
    typed().dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(amount()).toBe("1");
  expect(sides()).toEqual([
    ["600 Knights", "599"],
    ["500 Knights", "501"],
  ]);

  act(() => least.click());
  expect(amount()).toBe("0");
  expect(button(TRANSFER_TROOPS.pick)!.disabled).toBe(true);
  act(() => most.click());
  expect(amount()).toBe("600");
  await act(async () => button("Merge into 500 Knights")!.click());
  await act(async () => button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!.click());
  expect(swap).toHaveBeenCalledWith(expect.objectContaining({ count: 600 * Number(PRECISION) }));
});

it("confirms loss of held Oaths even with equal capacity", async () => {
  const record = { oaths: 1, oath_pick: 0 };
  const store = transferArmies(1, 1);
  for (const id of [201, 202])
    store.applyFacts([
      {
        model: "ArmyProgress",
        key: `0xf${id}2`,
        value: { ...store.require("ArmyProgress", { game_id: 1, explorer_id: id }), ...record },
      },
    ]);
  const { swap } = render(store);
  slide(50);
  expect(host.textContent).not.toMatch(LOSS_NOTICE);
  expect(button(CONFIRM_MERGE)).toBeUndefined();
  slide(600);
  expect(host.textContent).toMatch(LOSS_NOTICE);
  await act(async () => button("Merge into 500 Knights")!.click());
  expect(swap).not.toHaveBeenCalled();
  await act(async () => button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!.click());
  expect(swap).toHaveBeenCalledOnce();
  expect(swap).toHaveBeenCalledWith(
    expect.objectContaining({ from_explorer_id: 201, to_explorer_id: 202, count: 600 * Number(PRECISION) }),
  );
});

it("warns and confirms before a full merge destroys carried relics, and stays quiet on partial transfer", async () => {
  const store = transferArmies(1, 1);
  store.applyFacts([
    {
      model: "ArmyRelics",
      key: "0xa1",
      value: { game_id: 1, explorer_id: 201, blade: 2, ward: 0, plunder: 0, stamina_regen: 0, antidote: 0 },
    },
  ] as never);
  const { swap } = render(store);
  expect(host.textContent).toContain(TRANSFER_TROOPS.losesRelics("600 Knights"));
  slide(100);
  expect(host.textContent).not.toContain(TRANSFER_TROOPS.losesRelics("600 Knights"));
  slide(600);
  expect(host.textContent).toContain(TRANSFER_TROOPS.losesRelics("600 Knights"));
  await act(async () => button("Merge into 500 Knights")!.click());
  expect(swap).not.toHaveBeenCalled();
  await act(async () => button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!.click());
  expect(swap).toHaveBeenCalledOnce();
});

it("warns about both progression and active relics together when a merge destroys both", async () => {
  setBlockTimestampSource(() => 350);
  const store = transferArmies(3, 1);
  store.applyFacts([
    {
      model: "ArmyRelicEffect",
      key: "0xa2",
      value: { game_id: 1, explorer_id: 201, kind: "Ward", rank: 3, expires_at: "1550" },
    },
  ] as never);
  const { swap } = render(store);
  expect(host.textContent).toContain(TRANSFER_TROOPS.losesProgressAndRelics("600 Knights"));
  await act(async () => button("Merge into 500 Knights")!.click());
  expect(swap).not.toHaveBeenCalled();
  await act(async () => button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!.click());
  expect(swap).toHaveBeenCalledOnce();
});

it("refuses a stale confirmation when a relic arrives on the source army right before the final click", async () => {
  const store = transferArmies(2, 0);
  const { swap } = render(store);
  const failed = vi.spyOn(toast, "failed").mockReturnValue("changed");
  await act(async () => button("Merge into 500 Knights")!.click());
  const confirm = button(TRANSFER_TROOPS.confirmMerge("500 Knights"))!;
  await act(async () => {
    store.applyFacts([
      {
        model: "ArmyRelics",
        key: "0xa1",
        value: { game_id: 1, explorer_id: 201, blade: 1, ward: 0, plunder: 0, stamina_regen: 0, antidote: 0 },
      },
    ] as never);
    confirm.click();
  });
  expect(swap).not.toHaveBeenCalled();
  expect(failed).toHaveBeenCalledWith(
    expect.objectContaining({ message: TRANSFER_TROOPS.stale }),
    TRANSFER_TROOPS.failed,
  );
});

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { emptyTransferLoadout, troopTransferOutcome, type TransferBody, type TransferLoadout } from "./troop-transfer";

const fixture = new URL("../../../../contracts/l3/world-native/tests/fixtures/troop-transfer.txt", import.meta.url);
const [length, ...fields] = readFileSync(fixture, "utf8").trim().split(/\s+/);
const width = 7;
const cases = Array.from({ length: Number(length) }, (_, index) =>
  fields.slice(index * width, (index + 1) * width).map(Number),
);

const blade = { kind: "Blade", rank: 4, secondsLeft: 4800, expiresAt: 4800 } as const;
const ward = { kind: "Ward", rank: 3, secondsLeft: 2400, expiresAt: 2400 } as const;
const antidote = { kind: "Antidote", rank: 5, secondsLeft: 7200, expiresAt: 7200 } as const;
const plunder = { kind: "Plunder", rank: 2, secondsLeft: 4800, expiresAt: 4800 } as const;
const unused = { kind: "Ward", rank: 2 } as const;
const armyLoadout = {
  oaths: 12,
  active: [blade, ward, plunder, antidote],
  unused: [unused],
  logistics: 2,
  oathSlots: 4,
};
const slotLoadout = { oaths: 4, active: [ward], unused: [] };
const receiver = { oaths: 8, active: [antidote], unused: [], logistics: 3, oathSlots: 2 };
const body = (kind: number, count: number, loadout: TransferLoadout): TransferBody => ({
  kind: kind === 0 ? "army" : "slot",
  count,
  loadout,
});

it.each(cases)(
  "projects transfer %i → %i with %i troops, %i already there and %i moving",
  (sourceKind, targetKind, sourceCount, targetCount, amount, sourceEnds, seatsLoadout) => {
    const sourceLoadout = sourceKind === 0 ? armyLoadout : slotLoadout;
    const targetLoadout = targetCount === 0 ? emptyTransferLoadout : targetKind === 0 ? receiver : slotLoadout;
    const result = troopTransferOutcome(
      body(sourceKind!, sourceCount!, sourceLoadout),
      body(targetKind!, targetCount!, targetLoadout),
      amount!,
    );
    const seated = { oaths: armyLoadout.oaths, active: [blade, ward, antidote], unused: [] };
    expect(result.expectation).toMatchObject({
      expected_source_ends: Boolean(sourceEnds),
      expected_target_empty: targetCount === 0,
    });
    expect(result.enters).toEqual(seatsLoadout ? seated : emptyTransferLoadout);
    expect(result.stays.source).toEqual(sourceEnds ? null : sourceLoadout);
    expect(result.stays.target).toEqual(seatsLoadout ? seated : targetLoadout);
    if (seatsLoadout) {
      expect(result.ends).toEqual({ oaths: 0, active: [plunder], unused: [unused], logistics: 2, oathSlots: 4 });
    } else if (sourceEnds) {
      expect(result.ends).toEqual(
        sourceKind === 0 && targetKind === 0 ? { ...sourceLoadout, logistics: undefined } : sourceLoadout,
      );
    } else {
      expect(result.ends).toEqual(emptyTransferLoadout);
    }
  },
);

it("signs the native commitment vector for a whole bare army entering an empty slot", () => {
  const result = troopTransferOutcome(body(0, 600, emptyTransferLoadout), body(1, 0, emptyTransferLoadout), 600);
  expect(result.expectation.expected_loadout).toBe(fields.at(-1));
  const withRelic = troopTransferOutcome(
    body(0, 600, { ...emptyTransferLoadout, unused: [unused] }),
    body(1, 0, emptyTransferLoadout),
    600,
  );
  expect(withRelic.expectation.expected_loadout).not.toBe(result.expectation.expected_loadout);
});

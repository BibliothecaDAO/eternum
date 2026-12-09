import { expect, it } from "vitest";
import { receipt, rowEvent, setup, savedCheckpoint } from "./native/fixtures";
import { CHECKPOINT_SLICE_ROWS, WorldFold } from "./world-fold";

it("writes its checkpoint a slice of rows per turn, as the fold stood when the write began", async () => {
  const { native, decoder, fold } = setup();
  const balances = Array.from({ length: CHECKPOINT_SLICE_ROWS * 2 + 1 }, (_, entity) =>
    rowEvent("ResourceBalance", ["1", String(entity + 1), "28"], { balance: 100n }),
  );
  native.applyReceipt(fold, receipt(balances), 10, 0);
  const before = await savedCheckpoint(fold);
  let pauses = 0;

  const json = await fold.checkpointJson(async () => {
    if (pauses++ === 0)
      native.applyReceipt(fold, receipt([rowEvent("ResourceBalance", ["1", "1", "28"], { balance: 1n })]), 11, 0);
  });

  expect(await savedCheckpoint(WorldFold.restore(decoder.registry, JSON.parse(json)))).toEqual(before);
  expect(await savedCheckpoint(fold)).not.toEqual(before);
  expect(pauses).toBe(
    before.models.reduce((slices, { rows }) => slices + Math.ceil(rows.length / CHECKPOINT_SLICE_ROWS), 0),
  );
  expect(before.models.find(({ model }) => model === "ResourceBalance")!.rows).toHaveLength(
    CHECKPOINT_SLICE_ROWS * 2 + 1,
  );
});

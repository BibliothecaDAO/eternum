import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { PAYMENT_IN_FLIGHT_KEY } from "../../src/shell/shop/payment-in-flight-key.ts";
import { wrongRequest } from "./shop-request.mjs";

const { lords, treasury } = JSON.parse(
  readFileSync(new URL("../../../../contracts/common/addresses/dev.json", import.meta.url), "utf8"),
);
const transfer = { contract_address: lords, entry_point: "transfer", calldata: [treasury, "450", "0"] };
const right = {
  priced: { packId: "Rerolls10", lordsWei: "450" },
  asked: [[transfer]],
  declined: true,
  backOnTheShelf: true,
  kept: [],
};
const asking = (change) => ({ ...right, asked: [[{ ...transfer, ...change }]] });

it("passes the pack's own price in dev's LORDS, sent to dev's treasury, refused and back on the shelf", () => {
  expect(wrongRequest(right)).toBeNull();
});

it.each([
  ["another pack", /priced Welcome/, { ...right, priced: { ...right.priced, packId: "Welcome" } }],
  ["no request", /asked for 0 transactions/, { ...right, asked: [] }],
  ["a second transaction", /asked for 2 transactions/, { ...right, asked: [[transfer], [transfer]] }],
  ["a second call", /asked for 2 calls/, { ...right, asked: [[transfer, transfer]] }],
  ["another token", /another token/, asking({ contract_address: treasury })],
  ["another entry", /asked for approve/, asking({ entry_point: "approve" })],
  ["another receiver", /not to dev's treasury/, asking({ calldata: [lords, "450", "0"] })],
  ["another amount", /asked for 451, the price was 450/, asking({ calldata: [treasury, "451", "0"] })],
  ["a refusal not told", /did not say/, { ...right, declined: false }],
  ["no way back", /did not return/, { ...right, backOnTheShelf: false }],
  ["a payment kept", /never made/, { ...right, kept: [`${PAYMENT_IN_FLIGHT_KEY}:a`] }],
])("fails %s", (_, reason, played) => {
  expect(wrongRequest(played)).toMatch(reason);
});

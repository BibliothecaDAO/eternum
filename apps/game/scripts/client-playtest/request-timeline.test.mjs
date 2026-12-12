import { expect, it } from "vitest";

import { recordRequests, requestNameOf, spreadOf } from "./request-timeline.mjs";

const BALANCE = {
  url: "https://api.zan.top/public/starknet-mainnet",
  method: "POST",
  postData: JSON.stringify({
    jsonrpc: "2.0",
    method: "starknet_call",
    params: { request: { contract_address: "0x0124aeb495b9", entry_point_selector: "0x035a73cd311a" } },
  }),
};

it("names a node read by its contract and entrypoint, so two balances read twice show as the same name", () => {
  expect(requestNameOf(BALANCE)).toBe("POST api.zan.top starknet_call 0x124aeb 0x35a73c");
});

it("times each pay request from the press and leaves every other request out", () => {
  let hear;
  const recorded = recordRequests({ onEvent: (listener) => ((hear = listener), () => {}) });
  const sent = (requestId, url, wallTime) =>
    hear({
      method: "Network.requestWillBeSent",
      params: { requestId, wallTime, timestamp: 5, request: { ...BALANCE, url } },
    });
  sent("a", BALANCE.url, 1_000.25);
  sent("b", "https://play.realms.party/assets/index.js", 1_000.25);
  hear({ method: "Network.responseReceived", params: { requestId: "a", response: { status: 200 } } });
  expect(recorded.areAnswered()).toBe(false);
  hear({ method: "Network.loadingFinished", params: { requestId: "a", timestamp: 5.3 } });
  expect(recorded.areAnswered()).toBe(true);
  expect(recorded.since(1_000_000)).toEqual([{ at: 250, ms: 300, name: requestNameOf(BALANCE), status: 200 }]);
});

it("gives a mark's median and spread, leaving out the runs that never reached it", () => {
  expect(spreadOf([400, null, 100, 300, 200])).toEqual({ runs: 4, median: 250, min: 100, max: 400 });
  expect(spreadOf([undefined])).toBeNull();
});

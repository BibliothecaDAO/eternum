import { expect, it } from "vitest";

import { recordRequests, requestNameOf } from "./request-timeline.mjs";

const BALANCE = {
  url: "https://node.test/rpc",
  method: "POST",
  postData: JSON.stringify({
    jsonrpc: "2.0",
    method: "starknet_call",
    params: { request: { contract_address: "0x0124aeb495b9", entry_point_selector: "0x035a73cd311a" } },
  }),
};

it("names a node read by its contract and entrypoint, so two balances read twice show as the same name", () => {
  expect(requestNameOf(BALANCE)).toBe("POST node.test starknet_call 0x124aeb 0x35a73c");
});

const recording = async () => {
  let hear;
  const undelivered = [];
  const recorded = await recordRequests({
    onEvent: (listener) => ((hear = listener), () => {}),
    send: async () => undelivered.splice(0).forEach(hear),
  });
  return { recorded, hear, undelivered };
};

it("times every request the page's code makes, whatever its host, from the press, and leaves the page's own files out", async () => {
  const { recorded, hear } = await recording();
  const sent = (requestId, type) =>
    hear({
      method: "Network.requestWillBeSent",
      params: { requestId, type, wallTime: 1_000.25, timestamp: 5, request: BALANCE },
    });
  sent("a", "Fetch");
  sent("b", "Script");
  hear({ method: "Network.responseReceived", params: { requestId: "a", response: { status: 200 } } });
  expect(await recorded.areAnswered()).toBe(false);
  hear({ method: "Network.loadingFinished", params: { requestId: "a", timestamp: 5.3 } });
  expect(await recorded.areAnswered()).toBe(true);
  expect(recorded.since(1_000_000)).toEqual([{ at: 250, ms: 300, name: requestNameOf(BALANCE), status: 200 }]);
});

it("waits for a request the page has sent but the browser has not told of yet", async () => {
  const { recorded, undelivered } = await recording();
  undelivered.push({
    method: "Network.requestWillBeSent",
    params: { requestId: "a", type: "Fetch", wallTime: 1_000, timestamp: 5, request: BALANCE },
  });
  expect(await recorded.areAnswered()).toBe(false);
  undelivered.push({ method: "Network.loadingFinished", params: { requestId: "a", timestamp: 5.2 } });
  expect(await recorded.areAnswered()).toBe(true);
});

it("forgets what a page it has left was still asking, and not for a frame inside the page", async () => {
  const { recorded, hear } = await recording();
  hear({
    method: "Network.requestWillBeSent",
    params: { requestId: "a", type: "Fetch", wallTime: 1_000, timestamp: 5, request: BALANCE },
  });
  hear({ method: "Page.frameNavigated", params: { frame: { id: "inner", parentId: "page" } } });
  expect(await recorded.areAnswered()).toBe(false);
  hear({ method: "Page.frameNavigated", params: { frame: { id: "page" } } });
  expect(await recorded.areAnswered()).toBe(true);
  expect(recorded.since(1_000_000)).toEqual([]);
});

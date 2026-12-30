import { once } from "node:events";
import { request } from "node:http";
import { connect as openSocket } from "node:net";

import { afterEach, expect, it } from "vitest";

import { startLabApi } from "./lab-api.mjs";
import { createRunOwner } from "./run-owner.mjs";

const owner = createRunOwner();
afterEach(() => owner.releaseAll());

it("answers a lab page's identity reads as a signed-out player's, and names a read it has no answer for", async () => {
  const api = await startLabApi(owner);
  const read = async (path) => {
    const response = await fetch(`${api.origin}${path}`);
    return [response.status, await response.json()];
  };

  expect(await read("/api/auth/get-session")).toEqual([200, null]);
  expect(await read("/api/profiles?accounts=0x1,0x2")).toEqual([200, { profiles: {} }]);
  expect(await read("/api/seasons/1/players")).toEqual([200, { profiles: {}, own: null }]);
  expect([...api.unanswered]).toEqual([]);

  expect(await read("/api/directory?shard=1")).toEqual([404, { error: "not_answered_in_the_lab" }]);
  expect([...api.unanswered]).toEqual(["GET /api/directory"]);
});

it("refuses a page the internet and names the host it asked for, a lab's unreachable address and the browser's own calls aside", async () => {
  const api = await startLabApi(owner);
  const connect = async (path) => {
    const asked = request(api.origin, { method: "CONNECT", path }).end();
    const [{ statusCode }, socket] = await once(asked, "connect");
    socket.destroy();
    return statusCode;
  };

  expect(await connect("rpc.lab.invalid:443")).toBe(502);
  expect(await connect("usage-ping.brave.com:443")).toBe(502);
  expect([...api.unanswered]).toEqual([]);
  expect(await connect("fonts.example.com:443")).toBe(502);
  expect([...api.unanswered]).toEqual(["https://fonts.example.com"]);
});

it("takes any report a page sends without waiting for its answer, and still names a post a page waits for", async () => {
  const api = await startLabApi(owner);
  const post = async (path, mode) => {
    const asked = request(`${api.origin}${path}`, { method: "POST", headers: { "sec-fetch-mode": mode } }).end("{}");
    const [response] = await once(asked, "response");
    response.resume();
    return response.statusCode;
  };

  expect(await post("/api/any-new-report", "no-cors")).toBe(204);
  expect([...api.unanswered]).toEqual([]);
  expect(await post("/api/any-new-order", "cors")).toBe(404);
  expect([...api.unanswered]).toEqual(["POST /api/any-new-order"]);
});

it("outlives a browser killed while it asks for an outside host", async () => {
  const api = await startLabApi(owner);
  const { hostname, port } = new URL(api.origin);
  const killedWhileAsking = async () => {
    const browser = openSocket(Number(port), hostname);
    await once(browser, "connect");
    browser.write("CONNECT rpc.lab.invalid:443 HTTP/1.1\r\nHost: rpc.lab.invalid:443\r\n\r\n");
    browser.resetAndDestroy();
    await once(browser, "close");
  };

  await Promise.all(Array.from({ length: 50 }, killedWhileAsking));

  expect((await fetch(`${api.origin}/api/profiles`)).status).toBe(200);
});

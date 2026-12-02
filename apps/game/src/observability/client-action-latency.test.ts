import { beforeEach, describe, expect, it, vi } from "vitest";

let latency: typeof import("./client-action-latency");

beforeEach(async () => {
  vi.resetModules();
  latency = await import("./client-action-latency");
});

describe("client action latency", () => {
  beforeEach(() => {
    vi.spyOn(performance, "now")
      .mockReturnValueOnce(10)
      .mockReturnValueOnce(20)
      .mockReturnValueOnce(30)
      .mockReturnValueOnce(40)
      .mockReturnValueOnce(45)
      .mockReturnValueOnce(50)
      .mockReturnValueOnce(60);
  });

  it("records submit, stream, native store, and rendered action phases", () => {
    const actionId = latency.beginClientActionLatency({ operation: "explore_reveal", surface: "worldmap" });
    latency.recordClientActionPhase(actionId, "calls_built");
    latency.recordClientActionSubmitted(actionId, "0x0abc");
    latency.recordClientActionPreConfirmed("0xabc");
    latency.recordClientActionDiffReceived("0xabc");
    latency.recordClientActionStoreApplied("0xabc");
    latency.recordClientActionRendered(actionId);

    expect(latency.snapshotClientActionLatency()).toEqual([
      expect.objectContaining({
        actionId,
        operation: "explore_reveal",
        transactionHash: "0x0abc",
        phases: {
          click: 10,
          calls_built: 20,
          submitted: 30,
          pre_confirmed: 40,
          diff_received: 45,
          store_applied: 50,
          rendered: 60,
        },
      }),
    ]);
    expect(latency.summarizeClientActionLatency("explore_reveal")).toMatchObject({
      completed: 1,
      p50ClickToRenderedMs: 50,
      p95ClickToRenderedMs: 50,
      p50PreConfirmedToRenderedMs: 20,
      p95PreConfirmedToRenderedMs: 20,
    });
  });

  it("publishes every action's admission-to-visible sample for the gates to read", () => {
    latency.recordAdmissionToVisible(120);
    latency.recordAdmissionToVisible(148);
    expect((globalThis as { __admissionToVisibleMs?: number[] }).__admissionToVisibleMs).toEqual([120, 148]);
  });
});

describe("an action's send, as the game client reports its stages", () => {
  let clock = 0;
  const at = (ms: number) => (clock = ms);
  const sendOf = (actionId: string) =>
    latency
      .snapshotClientActionLatency()
      .find((record) => record.actionId === actionId)
      ?.send?.stages.map(({ stage, at, detail }) => [stage, at, detail ?? ""].join(" "));

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });

  it("gives a relayed send the stream's phases for its transaction, which it names only once they are past", () => {
    at(100);
    latency.recordClientActionSendStage("labor:1", "command");
    at(400);
    latency.recordClientActionDiffReceived("0x0c");
    at(404);
    latency.recordClientActionStoreApplied("0x0c");
    latency.recordClientActionDiffReceived("0x0d");
    at(900);
    latency.recordClientActionSendStage("labor:1", "included", "relay", "0xc");

    const [claim] = latency.snapshotClientActionLatency();
    expect(claim.send?.stages.map(({ stage, at }) => `${stage} ${at}`)).toEqual(["command 100", "included 900"]);
    expect(claim.phases).toEqual({ diff_received: 400, store_applied: 404 });
  });

  it("joins two overlapping actions each to its own send by hash, and keeps their stream phases apart", () => {
    at(100);
    const move = latency.beginClientActionLatency({ operation: "army_move", surface: "worldmap" });
    at(110);
    const explore = latency.beginClientActionLatency({ operation: "explore_reveal", surface: "worldmap" });
    at(120);
    latency.recordClientActionSendStage("1:1", "command");
    latency.recordClientActionSendStage("1:2", "command");
    at(130);
    latency.recordClientActionSendStage("1:2", "nonce", "known", "0x0b");
    latency.recordClientActionSendStage("1:1", "nonce", "read", "0x0a");
    at(300);
    latency.recordClientActionSendStage("1:2", "answered", "proxy", "0xb");
    latency.recordClientActionSubmitted(explore, "0xb");
    at(320);
    latency.recordClientActionSendStage("1:1", "answered", "herald", "0xa");
    latency.recordClientActionSubmitted(move, "0xa");
    at(340);
    latency.recordClientActionPreConfirmed("0x0a");
    latency.recordClientActionSendStage("1:1", "included", "herald", "0xa");
    latency.recordClientActionSendStage("1:1", "settled", undefined, "0xa");

    expect(latency.snapshotClientActionLatency().map((record) => record.actionId)).toEqual([move, explore]);
    expect(sendOf(move)).toEqual([
      "command 120 ",
      "nonce 130 read",
      "answered 320 herald",
      "included 340 herald",
      "settled 340 ",
    ]);
    expect(sendOf(explore)).toEqual(["command 120 ", "nonce 130 known", "answered 300 proxy"]);
    expect(latency.snapshotClientActionLatency().map((record) => record.phases)).toEqual([
      { click: 100, submitted: 320, pre_confirmed: 340 },
      { click: 110, submitted: 300 },
    ]);
  });

  it("keeps the stream's phases when the action learns its hash after Herald reported the transaction", () => {
    at(10);
    const move = latency.beginClientActionLatency({ operation: "army_move", surface: "worldmap" });
    at(12);
    const explore = latency.beginClientActionLatency({ operation: "explore_reveal", surface: "worldmap" });
    at(20);
    latency.recordClientActionSendStage("1:1", "command");
    latency.recordClientActionSendStage("1:2", "command");
    at(30);
    latency.recordClientActionSendStage("1:1", "nonce", "known", "0x00a");
    latency.recordClientActionSendStage("1:2", "nonce", "known", "0x0b");
    at(100);
    latency.recordClientActionDiffReceived("0xa");
    at(101);
    latency.recordClientActionStoreApplied("0x0a");
    at(102);
    latency.recordClientActionRendered(move);
    latency.recordClientActionDiffReceived("0xB");
    at(103);
    latency.recordClientActionSendStage("1:1", "answered", "herald", "0xa");
    latency.recordClientActionSubmitted(move, "0xA");
    at(104);
    latency.recordClientActionSubmitted(explore, "0x0b");

    const [first, second] = latency.snapshotClientActionLatency();
    expect(latency.snapshotClientActionLatency()).toHaveLength(2);
    expect(first).toMatchObject({
      actionId: move,
      operation: "army_move",
      transactionHash: "0xA",
      send: { key: "1:1" },
    });
    expect(first?.phases).toEqual({ click: 10, diff_received: 100, store_applied: 101, rendered: 102, submitted: 103 });
    expect(second).toMatchObject({ actionId: explore, transactionHash: "0x0b", send: { key: "1:2" } });
    expect(second?.phases).toEqual({ click: 12, diff_received: 102, submitted: 104 });
  });

  it("keeps the earlier time of a phase both the action and its send saw", () => {
    at(10);
    const action = latency.beginClientActionLatency({ operation: "explore_reveal", surface: "worldmap" });
    latency.recordClientActionSendStage("1:1", "command");
    at(20);
    latency.recordClientActionSendStage("1:1", "nonce", "known", "0xa");
    at(30);
    latency.recordClientActionDiffReceived("0xa");
    at(40);
    latency.recordClientActionPhase(action, "diff_received");
    latency.recordClientActionSubmitted(action, "0xa");

    expect(latency.snapshotClientActionLatency().map((record) => record.phases)).toEqual([
      { click: 10, diff_received: 30, submitted: 40 },
    ]);
  });

  it("keeps a send no action claimed as its own record, hash and stream phases included", () => {
    at(5);
    latency.recordClientActionSendStage("2:7", "command");
    latency.recordClientActionSendStage("2:7", "nonce", "known", "0xc");
    at(9);
    latency.recordClientActionDiffReceived("0xc");

    expect(latency.snapshotClientActionLatency()).toEqual([
      {
        actionId: "send:2:7",
        operation: "send",
        surface: "unattributed",
        transactionHash: "0xc",
        phases: { diff_received: 9 },
        send: {
          key: "2:7",
          stages: [
            { stage: "command", at: 5 },
            { stage: "nonce", at: 5, detail: "known" },
          ],
        },
      },
    ]);
  });

  it("keeps each stage once, and drops the stages of a send it has already let go", () => {
    for (let send = 1; send <= 401; send += 1) latency.recordClientActionSendStage(`1:${send}`, "command");
    latency.recordClientActionSendStage("1:2", "settled");
    latency.recordClientActionSendStage("1:2", "settled", "TransactionNotSentError");
    latency.recordClientActionSendStage("1:1", "settled");

    const kept = latency.snapshotClientActionLatency();
    expect(kept.map((record) => record.send?.key)).toEqual(Array.from({ length: 400 }, (_, index) => `1:${index + 2}`));
    expect(kept[0]?.send?.stages.map(({ stage, detail }) => [stage, detail])).toEqual([
      ["command", undefined],
      ["settled", undefined],
    ]);
  });
});

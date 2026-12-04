import { act, Profiler } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let latency: typeof import("@/observability/client-action-latency");
let ActionTimelineOverlay: typeof import("./action-timeline-overlay").ActionTimelineOverlay;
let host: HTMLDivElement;
let root: Root;
let clock = 0;
const at = (ms: number) => (clock = ms);

beforeEach(async () => {
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.resetModules();
  latency = await import("@/observability/client-action-latency");
  ({ ActionTimelineOverlay } = await import("./action-timeline-overlay"));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  window.history.replaceState({}, "", "/");
});

describe("the action timeline", () => {
  it("shows nothing to a player and does not re-render while actions are recorded", () => {
    window.history.replaceState({}, "", "/g/0x1/2/map");
    let commits = 0;
    act(() =>
      root.render(
        <Profiler id="timeline" onRender={() => (commits += 1)}>
          <ActionTimelineOverlay />
        </Profiler>,
      ),
    );
    const mounted = commits;

    act(() => latency.recordClientActionSendStage("1:1", "command"));
    act(() => latency.recordClientActionSendStage("1:1", "release-ready"));
    act(() => void latency.beginClientActionLatency({ operation: "explore_reveal", surface: "worldmap" }));

    expect(host.textContent).toBe("");
    expect(commits - mounted).toBe(0);

    window.history.replaceState({}, "", "/g/0x1/2/map?logs=1");
    act(() => root.render(<ActionTimelineOverlay key="logs" />));
    act(() => latency.recordClientActionSendStage("1:2", "command"));
    expect(host.textContent).not.toBe("");
  });

  it("names, under ?logs=1, each step of an action's send and its stream, timed from the click", () => {
    window.history.replaceState({}, "", "/g/0x1/2/map?logs=1");
    act(() => root.render(<ActionTimelineOverlay />));

    act(() => {
      at(1_000);
      const action = latency.beginClientActionLatency({ operation: "explore_reveal", surface: "worldmap" });
      at(1_200);
      latency.recordClientActionSendStage("1:1", "command");
      at(1_203);
      latency.recordClientActionSendStage("1:1", "release-ready");
      latency.recordClientActionSendStage("1:1", "left-queue");
      latency.recordClientActionSendStage("1:1", "nonce", "known", "0xabc");
      at(40_200);
      latency.recordClientActionSendStage("1:1", "answered", "proxy", "0xabc");
      latency.recordClientActionSubmitted(action, "0xabc");
      at(40_230);
      latency.recordClientActionSendStage("1:1", "included", "herald", "0xabc");
      latency.recordClientActionSendStage("1:1", "settled", undefined, "0xabc");
      at(40_500);
      latency.recordClientActionRendered(action);
      at(41_000);
      latency.recordClientActionSendStage("1:2", "command");
      at(41_090);
      latency.recordClientActionSendStage("1:2", "settled", "TransactionNotSentError");
    });

    expect([...host.querySelectorAll("li")].map((line) => line.textContent)).toEqual([
      "send 1:2 · command +0ms · settled TransactionNotSentError +90ms",
      "explore_reveal · command +200ms · release-ready +203ms · left-queue +203ms · nonce known +203ms · " +
        "answered proxy +39.2s · submitted +39.2s · included herald +39.2s · settled +39.2s · rendered +39.5s",
    ]);
  });
});

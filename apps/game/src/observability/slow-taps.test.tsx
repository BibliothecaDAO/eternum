import { SLOW_TAP_PATH } from "@realms-world/identity";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { words } from "@/ui/design-system/kit/words";
import { recordClientActionSendStage } from "./client-action-latency";
import { holdTap, reportSlowTaps, timeSigning, watchSend } from "./slow-taps";

type Entries = { getEntries: () => unknown[] };
const observers = new Map<string, (list: Entries) => void>();
let now = 0;
const sendBeacon = vi.fn<(url: string, body: string) => boolean>(() => true);
const reports = () => sendBeacon.mock.calls.map(([url, body]) => ({ url, ...JSON.parse(body) }));

beforeAll(() => {
  vi.stubGlobal(
    "PerformanceObserver",
    class {
      static supportedEntryTypes = ["event", "long-animation-frame"];
      constructor(private readonly listener: (list: Entries) => void) {}
      observe({ type }: { type: string }) {
        observers.set(type, this.listener);
      }
    },
  );
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { sendBeacon }));
  reportSlowTaps();
});

beforeEach(() => {
  vi.useFakeTimers();
  sendBeacon.mockClear();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  window.history.replaceState(null, "", "/g/0x534e/7/map?x=1");
  document.body.innerHTML = `
    <div aria-label="${words.players.title}"><button><b>${words.chat.send}</b><i>1,200</i></button></div>
    <button id="player">Krump</button>`;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

afterAll(() => vi.unstubAllGlobals());

const press = (target: Element, at: number, event: Event = new Event("pointerdown", { bubbles: true })) => {
  Object.defineProperty(event, "timeStamp", { value: at });
  target.dispatchEvent(event);
};
const observed = (type: string, entries: unknown[]) => observers.get(type)!({ getEntries: () => entries });
const interaction = (over: object) => ({
  duration: 1_800,
  interactionId: 5,
  processingEnd: 1_500,
  processingStart: 1_400,
  startTime: 100,
  ...over,
});
const reach = (key: string, stage: Parameters<typeof watchSend>[1], at: number, detail?: string) => {
  now = at;
  recordClientActionSendStage(key, stage, detail);
  watchSend(key, stage);
};

it("reports a tap the browser answered late once, with its button, its steps and the script that held it", () => {
  const label = document.querySelector("div button b")!;
  press(label, 100);
  label.textContent = words.chat.loading;
  observed("event", [interaction({ duration: 1_200 }), interaction({}), interaction({ interactionId: 0 })]);
  observed("long-animation-frame", [
    {
      duration: 1_300,
      startTime: 90,
      scripts: [
        {
          duration: 1_250,
          invoker: "FrameRequestCallback",
          sourceCharPosition: 42,
          sourceFunctionName: "draw",
          sourceURL: "https://play.realms.party/assets/map-1a2b.js",
        },
      ],
    },
  ]);
  vi.advanceTimersByTime(1_000);

  expect(reports()).toEqual([
    {
      url: SLOW_TAP_PATH,
      control: `${words.chat.send} in ${words.players.title}`,
      page: "/g/map",
      touch: false,
      ms: 1_800,
      steps: [
        { name: "handling", ms: 1_300 },
        { name: "handled", ms: 1_400 },
        { name: "painted", ms: 1_800 },
      ],
      script: "FrameRequestCallback=1250ms@draw:map-1a2b.js:42",
    },
  ]);
});

it("charges the press's slowest handler to handling, on the page that was pressed", () => {
  press(document.querySelector("div button")!, 5_000);
  window.history.replaceState(null, "", "/season");
  observed("event", [
    interaction({ startTime: 5_010, processingStart: 5_011, processingEnd: 5_012, duration: 1_408 }),
    interaction({ startTime: 5_012, processingStart: 5_013, processingEnd: 6_413, duration: 1_408 }),
  ]);
  vi.advanceTimersByTime(1_000);

  expect(reports().map(({ page, steps }) => ({ page, steps }))).toEqual([
    {
      page: "/g/map",
      steps: [
        { name: "handling", ms: 13 },
        { name: "handled", ms: 1_413 },
        { name: "painted", ms: 1_420 },
      ],
    },
  ]);
});

it("charges no handler for time the page was busy elsewhere between a press and its release", () => {
  const button = document.querySelector("div button")!;
  const release = new Event("click", { bubbles: true });
  press(button, 7_000);
  press(button, 7_100, release);
  observed("event", [
    interaction({ startTime: 7_000, processingStart: 7_001, processingEnd: 7_002, duration: 1_420 }),
    interaction({ startTime: 7_100, processingStart: 8_401, processingEnd: 8_405, duration: 1_320 }),
  ]);
  vi.advanceTimersByTime(1_000);

  expect(reports().map(({ steps }) => steps)).toEqual([
    [
      { name: "handling", ms: 1_301 },
      { name: "handled", ms: 1_305 },
      { name: "painted", ms: 1_320 },
    ],
  ]);
});

it("names no player: a button whose text is not the game's own is told by its kind", () => {
  press(document.querySelector("#player")!, 100);
  observed("event", [interaction({})]);
  vi.advanceTimersByTime(1_000);

  expect(sendBeacon.mock.calls[0]![1]).not.toContain("Krump");
  expect(reports()[0].control).toBe("button");
});

it("reports a slow command with the button that sent it and each step's time since the tap", async () => {
  press(document.querySelector("div button")!, 1_000);
  const account = timeSigning({ signer: { signTransaction: async () => ["0x1"] } });
  reach("1:1", "command", 1_020, "Explore");
  reach("1:1", "nonce", 1_030, "known");
  now = 1_090;
  expect(await account.signer.signTransaction()).toEqual(["0x1"]);
  reach("1:1", "answered", 1_300, "proxy");
  reach("1:1", "included", 2_600, "herald");
  reach("1:1", "settled", 2_610);
  vi.advanceTimersByTime(1_000);

  expect(reports()).toEqual([
    {
      url: SLOW_TAP_PATH,
      control: `${words.chat.send} in ${words.players.title}`,
      command: "Explore",
      page: "/g/map",
      touch: false,
      ms: 1_610,
      steps: [
        { name: "command Explore", ms: 20 },
        { name: "nonce known", ms: 30 },
        { name: "signed", ms: 90 },
        { name: "answered proxy", ms: 300 },
        { name: "included herald", ms: 1_600 },
        { name: "settled", ms: 1_610 },
      ],
    },
  ]);
});

it("reports a tap held by the page and then by its command once, with both", () => {
  press(document.querySelector("div button")!, 10_000);
  reach("2:1", "command", 11_150, "Battle");
  observed("event", [
    interaction({ startTime: 10_000, processingStart: 10_010, processingEnd: 11_160, duration: 1_200 }),
  ]);
  vi.advanceTimersByTime(1_000);
  reach("2:1", "settled", 12_600);
  vi.advanceTimersByTime(1_000);

  expect(reports()).toEqual([
    {
      url: SLOW_TAP_PATH,
      control: `${words.chat.send} in ${words.players.title}`,
      command: "Battle",
      page: "/g/map",
      touch: false,
      ms: 2_600,
      steps: [
        { name: "handling", ms: 10 },
        { name: "command Battle", ms: 1_150 },
        { name: "handled", ms: 1_160 },
        { name: "painted", ms: 1_200 },
        { name: "settled", ms: 2_600 },
      ],
    },
  ]);
});

it("names a shortcut by its key, not by a button of the page", () => {
  press(document.body, 20_000, new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  reach("3:1", "command", 20_010, "Explore");
  reach("3:1", "settled", 21_500);
  vi.advanceTimersByTime(1_000);

  expect(reports().map(({ control, command, ms }) => ({ control, command, ms }))).toEqual([
    { control: "keydown Enter", command: "Explore", ms: 1_500 },
  ]);
});

it("times a command its button readied first from the tap, when the button held it", () => {
  press(document.querySelector("div button")!, 40_000);
  const resumeTap = holdTap();
  observed("event", [interaction({ startTime: 40_000, processingEnd: 40_010, processingStart: 40_005 })]);
  vi.advanceTimersByTime(1_500);
  press(document.querySelector("#player")!, 41_000);
  vi.advanceTimersByTime(500);
  resumeTap();
  reach("5:1", "command", 41_500, "SetAccountSkin");
  reach("5:1", "settled", 42_500);
  vi.advanceTimersByTime(45_000);

  expect(reports().map(({ control, command, ms }) => ({ control, command, ms }))).toEqual([
    { control: `${words.chat.send} in ${words.players.title}`, command: "SetAccountSkin", ms: 2_500 },
  ]);
});

it("reports a held tap the page answered late once, when no command follows", () => {
  press(document.querySelector("div button")!, 45_000);
  holdTap();
  observed("event", [interaction({ startTime: 45_000, processingEnd: 45_010, processingStart: 45_005 })]);
  vi.advanceTimersByTime(45_000);

  expect(reports().map(({ command, ms }) => ({ command, ms }))).toEqual([{ command: undefined, ms: 1_800 }]);
});

it("tells a send signed again after its nonce was refused from one slow to sign", async () => {
  const account = timeSigning({ signer: { signTransaction: async () => ["0x1"] } });
  press(document.querySelector("div button")!, 47_000);
  reach("7:1", "command", 47_010, "Explore");
  reach("7:1", "nonce", 47_030, "known");
  now = 47_090;
  await account.signer.signTransaction();
  now = 48_000;
  await account.signer.signTransaction();
  reach("7:1", "answered", 48_150, "proxy");
  reach("7:1", "settled", 48_300);
  vi.advanceTimersByTime(1_000);

  expect(reports().map(({ steps }) => steps)).toEqual([
    [
      { name: "command Explore", ms: 10 },
      { name: "nonce known", ms: 30 },
      { name: "signed", ms: 90 },
      { name: "signed-again", ms: 1_000 },
      { name: "answered proxy", ms: 1_150 },
      { name: "settled", ms: 1_300 },
    ],
  ]);
});

it("leaves another send's signing out of a refused tap's report", async () => {
  const account = timeSigning({ signer: { signTransaction: async () => ["0x1"] } });
  press(document.querySelector("div button")!, 50_000);
  reach("6:1", "command", 50_010, "Explore");
  reach("6:1", "nonce", 50_020, "known");
  now = 50_090;
  await account.signer.signTransaction();
  reach("6:1", "settled", 51_500, "TransactionNotSentError");
  vi.advanceTimersByTime(100);
  reach("6:2", "command", 51_600, "Claim");
  reach("6:2", "nonce", 51_650, "known");
  now = 51_700;
  await account.signer.signTransaction();
  vi.advanceTimersByTime(1_000);

  expect(reports().map(({ ms, steps }) => ({ ms, steps }))).toEqual([
    {
      ms: 1_500,
      steps: [
        { name: "command Explore", ms: 10 },
        { name: "nonce known", ms: 20 },
        { name: "signed", ms: 90 },
        { name: "settled TransactionNotSentError", ms: 1_500 },
      ],
    },
  ]);
});

it("reports no quick command, and none the page sent by itself after a tap", () => {
  press(document.querySelector("div button")!, 30_000);
  reach("4:1", "command", 30_020, "Explore");
  reach("4:1", "settled", 30_400);
  press(document.querySelector("div button")!, 31_000);
  vi.advanceTimersByTime(100);
  reach("4:2", "command", 31_100, "Claim");
  reach("4:2", "settled", 39_000);
  vi.advanceTimersByTime(1_000);

  expect(reports()).toEqual([]);
});

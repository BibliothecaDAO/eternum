// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Chat reads each player's account through our guardian (app-chat.test.tsx proves that path); here none is known.
vi.mock("@/shell/herald", async (original) => {
  const none = () => null;
  return { ...(await original<typeof import("@/shell/herald")>()), useRealmsAccountOf: () => none };
});
vi.mock("@realms-world/identity", async (original) => ({
  ...(await original<typeof import("@realms-world/identity")>()),
  fetchIdentityProfiles: async (_origin: string, accounts: string[]) =>
    Object.fromEntries(accounts.map((account) => [account, { name: null, portrait: null }])),
}));
// The game's players to mention need a game; these read rows, replies and links, with no one to mention.
vi.mock("../hooks/use-chat-mentions", () => ({ useChatMentions: () => ({ me: null, choices: [], names: [] }) }));

import { GLOBAL_CHAT_CHANNEL_ID } from "@bibliothecadao/types";
import { HUD_PHONE, HUD_SHEET } from "@/tokens";
import { layOutChatLists } from "@/hooks/use-stick-to-latest.test-support";
import { GLOBAL_ROOM } from "../model/chat-rooms";
import { useRealtimeChatStore } from "../model/store";
import type { DirectMessage, WorldChatMessage } from "../model/types";
import { RealtimeChatShell } from "./realtime-chat-shell";
import { CHAT_WORDS } from "@/ui/design-system/kit/words";

const SELF = "0x7";
const ALDRIC = "0xa1d";
const CORWIN = "0xc0";
const THREAD = `${SELF}|${ALDRIC}`;
const DOCS = "https://docs.realms.party/frontier/expedition";
const VIDEO = "https://www.youtube.com/watch?v=ruin-run";

const said = (id: string, playerId: string, minute: number, content: string, metadata?: object): WorldChatMessage =>
  ({
    id,
    zoneId: GLOBAL_CHAT_CHANNEL_ID,
    sender: { playerId, displayName: playerId === ALDRIC ? "Aldric" : "Corwin" },
    content,
    createdAt: new Date(Date.UTC(2026, 9, 28, 12, minute)).toISOString(),
    ...(metadata ? { metadata } : {}),
  }) as WorldChatMessage;

const sendWorldMessage = vi.fn(() => Promise.resolve());
const sendDirectMessage = vi.fn(() => Promise.resolve());
const scrolledTo: string[] = [];

/** Global, as a busy evening reads it; and a conversation with Aldric. No socket, no fetch. */
const install = () => {
  const { actions } = useRealtimeChatStore.getState();
  const room = [
    said("m1", ALDRIC, 0, "does exploring give labor?"),
    said("m2", ALDRIC, 2, "or only the camps?"),
    said("m3", CORWIN, 3, "sent 1,200 knights, 3,046 left at home"),
    said("m4", CORWIN, 4, "camps and rifts", {
      replyTo: { id: "m1", playerId: ALDRIC, excerpt: "does exploring give labor?" },
    }),
    said("m5", ALDRIC, 20, `read ${DOCS} and ${VIDEO}`),
  ];
  const whisper: DirectMessage = {
    id: "d1",
    threadId: THREAD,
    senderId: ALDRIC,
    recipientId: SELF,
    content: "merge armies tomorrow?",
    createdAt: new Date(Date.UTC(2026, 9, 28, 12, 30)).toISOString(),
  };
  useRealtimeChatStore.setState({
    connectionStatus: "connected",
    // The block list as the server answered it: nobody muted.
    blockList: { blocked: [], version: 0 },
    identity: { playerId: SELF, displayName: "You" },
    joinedZoneIds: [GLOBAL_CHAT_CHANNEL_ID],
    activeZoneId: GLOBAL_CHAT_CHANNEL_ID,
    activeThreadId: undefined,
    worldZones: {
      [GLOBAL_CHAT_CHANNEL_ID]: {
        zoneId: GLOBAL_CHAT_CHANNEL_ID,
        messages: room,
        unreadCount: 0,
        hasMoreHistory: false,
        lastFetchedCursor: null,
        isFetchingHistory: false,
        pendingMessages: [],
      },
    },
    dmThreads: {
      [THREAD]: {
        thread: { id: THREAD, participants: [SELF, ALDRIC], createdAt: new Date(0).toISOString(), unreadCounts: {} },
        messages: [whisper],
        hasMoreHistory: false,
        lastFetchedCursor: undefined,
        isFetchingHistory: false,
        pendingMessages: [],
      },
    },
    onlinePlayers: { [ALDRIC]: { playerId: ALDRIC, displayName: "Aldric", isOnline: true, isTypingInThreadIds: [] } },
    view: { kind: "room", zoneId: GLOBAL_CHAT_CHANNEL_ID },
    actions: {
      ...actions,
      initializeClient: () => undefined,
      resetClient: () => undefined,
      loadWorldHistory: () => Promise.resolve(),
      loadDirectHistory: () => Promise.resolve(),
      sendWorldMessage,
      sendDirectMessage,
    },
  });
};

let host: HTMLDivElement;
let styleEl: HTMLStyleElement;
let root: Root;
let undoLayout: () => void;
const opened = vi.fn();
const MESSAGE_ROW_CSS = readFileSync(join(__dirname, "./shared/message-row.css"), "utf8");
const HUD_SHEET_CSS = readFileSync(join(__dirname, "../../../../design-system/kit/hud-sheet.css"), "utf8");

const resolveTheme = (css: string): string =>
  css
    .replace(/theme\(spacing\.(\d+(?:\.\d+)?)\)/g, (_match, step) => `${Number(step) * 4}px`)
    .replace(/theme\([^)]+\)/g, "0px");

const unwrapCoarseMedia = (css: string): string => {
  let out = "";
  let index = 0;
  while (index < css.length) {
    const start = css.indexOf("@media (pointer: coarse)", index);
    if (start === -1) return out + css.slice(index);
    const open = css.indexOf("{", start);
    if (open === -1) return out + css.slice(index);
    out += css.slice(index, start);
    let depth = 1;
    let cursor = open + 1;
    while (cursor < css.length && depth > 0) {
      if (css[cursor] === "{") depth += 1;
      else if (css[cursor] === "}") depth -= 1;
      cursor += 1;
    }
    out += css.slice(open + 1, cursor - 1);
    index = cursor;
  }
  return out;
};

const evalCssPx = (value: string, controlPx: number): number => {
  const expanded = value.trim().replaceAll("var(--hud-control)", `${controlPx}px`);
  const calc = /^calc\((.+)\)$/.exec(expanded);
  const body = (calc ? calc[1] : expanded).trim();
  const binary = /^(-?\d+(?:\.\d+)?)px\s*([+-])\s*(-?\d+(?:\.\d+)?)px$/.exec(body);
  if (binary) {
    const left = Number(binary[1]);
    const right = Number(binary[3]);
    return binary[2] === "+" ? left + right : left - right;
  }
  const single = /^(-?\d+(?:\.\d+)?)px$/.exec(body);
  return single ? Number(single[1]) : 0;
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  undoLayout = layOutChatLists();
  sendWorldMessage.mockClear();
  sendDirectMessage.mockClear();
  opened.mockClear();
  scrolledTo.length = 0;
  vi.stubGlobal("open", opened);
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledTo.push(this.getAttribute("data-message-id") ?? "");
  };
  styleEl = document.createElement("style");
  styleEl.textContent = MESSAGE_ROW_CSS;
  document.head.append(styleEl);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  install();
  act(() => root.render(<RealtimeChatShell rooms={[GLOBAL_ROOM]} />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  styleEl.remove();
  undoLayout();
  vi.unstubAllGlobals();
});

const row = (id: string) => host.querySelector<HTMLElement>(`li[data-message-id="${id}"]`)!;
/** The run head's name over a message, if it starts a run. */
const runName = (id: string) => row(id).querySelector("p button")?.textContent ?? null;
const words = (id: string) => row(id).querySelector("[data-message-words]")?.textContent;
const buttonIn = (element: Element, text: string) =>
  [...element.querySelectorAll("button")].find((button) => button.textContent === text);
const replyButtonIn = (element: Element) => buttonIn(element, CHAT_WORDS.reply);
const pointer = (type: string, pointerType: string, x: number, y = 100) => {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
};
const field = () => host.querySelector<HTMLInputElement>('input[aria-label="Message"]')!;
const type = (text: string) =>
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
const send = () => act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());

describe("a room's messages", () => {
  it("draws a sender's run under one name and time, and starts a run for a new sender, a gap and a reply", () => {
    expect(runName("m1")).toBe("Aldric");
    expect(runName("m2")).toBeNull();
    expect(runName("m3")).toBe("Corwin");
    expect(runName("m4")).toBe("Corwin");
    expect(runName("m5")).toBe("Aldric");
    expect(host.textContent).not.toMatch(/<Aldric>|\[\d\d:\d\d\]/);
  });

  it("reads a run's head as its time, then its sender, then the words, and a message within the run as its words alone", () => {
    const parts = (id: string) =>
      [...row(id).querySelector("p")!.children].map((part) =>
        part.matches("[data-message-time]")
          ? "time"
          : part.matches("[data-message-words]")
            ? "words"
            : part.textContent,
      );
    expect(parts("m1")).toEqual(["time", "Aldric", "words"]);
    expect(parts("m2")).toEqual(["words"]);
    expect(parts("m4")).toEqual(["time", "Corwin", "words"]);
    expect(row("m4").querySelector(".min-w-0")!.firstElementChild!.matches("button")).toBe(true);
    expect(row("m4").querySelector(".min-w-0")!.lastElementChild!.matches("p")).toBe(true);
  });

  it("leaves numbers as words: no place, no button in them", () => {
    expect(words("m3")).toBe("sent 1,200 knights, 3,046 left at home");
    expect(row("m3").querySelectorAll("[data-message-words] button, [data-message-words] a")).toHaveLength(0);
  });

  it("quotes what a reply answers over it, and shows that message when the quote is pressed", () => {
    const quote = row("m4").querySelector("button")!;
    expect(quote.textContent).toBe("Aldricdoes exploring give labor?");
    act(() => quote.click());
    expect(scrolledTo).toEqual(["m1"]);
    expect(row("m1").className).toContain("bg-hud-hover");
  });

  it("answers a message: its sender and words over the field, then sent with the reply, the field free again", async () => {
    const reply = replyButtonIn(row("m2"))!;
    const overlayStyle = getComputedStyle(reply.parentElement!);
    expect(overlayStyle.position).toBe("absolute");
    expect(overlayStyle.opacity).toBe("0");
    expect(getComputedStyle(reply).pointerEvents).toBe("none");
    act(() => reply.click());
    const bar = host.querySelector("form")!.firstElementChild!;
    expect(bar.textContent).toContain("Aldric");
    expect(bar.textContent).toContain("or only the camps?");
    type("only the camps");
    await send();
    expect(sendWorldMessage).toHaveBeenCalledWith(GLOBAL_CHAT_CHANNEL_ID, {
      content: "only the camps",
      zoneId: GLOBAL_CHAT_CHANNEL_ID,
      metadata: { replyTo: { id: "m2", playerId: ALDRIC, excerpt: "or only the camps?" } },
    });
    expect(host.querySelector("form")!.textContent).not.toContain("or only the camps?");
  });

  it("puts a reply away with its cross, and sends what follows as a plain message", async () => {
    act(() => replyButtonIn(row("m2"))!.click());
    act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${CHAT_WORDS.cancelReply}"]`)!.click());
    type("hello");
    await send();
    expect(sendWorldMessage).toHaveBeenCalledWith(GLOBAL_CHAT_CHANNEL_ID, {
      content: "hello",
      zoneId: GLOBAL_CHAT_CHANNEL_ID,
    });
  });

  it("never inserts an in-flow Reply row or jumps scroll on click or tap, and a mouse never swipes", () => {
    const press = (pointerType: string, from: number, to = from) =>
      act(() => {
        row("m3").dispatchEvent(pointer("pointerdown", pointerType, from));
        row("m3").dispatchEvent(pointer("pointerup", pointerType, to));
      });
    const beforeChildren = row("m3").childElementCount;
    press("mouse", 20);
    press("touch", 20);
    press("mouse", 20, 100);
    expect(row("m3").childElementCount).toBe(beforeChildren);
    expect(getComputedStyle(replyButtonIn(row("m3"))!.parentElement!).position).toBe("absolute");
    expect(scrolledTo).toEqual([]);
    expect(host.querySelector("form")!.textContent).not.toContain("sent 1,200 knights");
  });

  it.each([
    ["desktop", false, Number.parseFloat(HUD_SHEET.control)],
    ["coarse-pointer phone", true, Number.parseFloat(HUD_PHONE.control)],
  ])(
    "keeps a row's Reply button inside its own row so consecutive Reply buttons never overlap on %s",
    (_label, coarse, controlPx) => {
      const sheet = document.createElement("style");
      const combined = resolveTheme(`${HUD_SHEET_CSS}\n${MESSAGE_ROW_CSS}`);
      sheet.textContent = coarse ? unwrapCoarseMedia(combined) : combined;
      document.head.append(sheet);
      try {
        const messageRow = row("m2");
        const reply = replyButtonIn(messageRow)!;
        const rowStyle = getComputedStyle(messageRow);
        const overlayStyle = getComputedStyle(reply.parentElement!);
        const buttonStyle = getComputedStyle(reply);
        const replyTop = evalCssPx(overlayStyle.top, controlPx);
        const replyHeight = evalCssPx(buttonStyle.height, controlPx);
        const rowHeight = Math.max(
          evalCssPx(rowStyle.minHeight, controlPx),
          evalCssPx(rowStyle.paddingTop, controlPx) + evalCssPx(rowStyle.paddingBottom, controlPx) + 20,
        );
        expect(replyHeight).toBeGreaterThan(0);
        expect(replyTop + replyHeight).toBeLessThanOrEqual(rowHeight);
      } finally {
        sheet.remove();
      }
    },
  );

  it("answers a message swiped right on a phone", () => {
    act(() => {
      row("m3").dispatchEvent(pointer("pointerdown", "touch", 20));
      row("m3").dispatchEvent(pointer("pointerup", "touch", 100));
    });
    expect(host.querySelector("form")!.textContent).toContain("sent 1,200 knights");
  });

  it("answers a message on a 450ms touch long-press, suppresses context menu, and cancels when moved or released early", () => {
    vi.useFakeTimers();
    try {
      act(() => {
        row("m3").dispatchEvent(pointer("pointerdown", "touch", 20, 100));
        vi.advanceTimersByTime(449);
        row("m3").dispatchEvent(pointer("pointerup", "touch", 20, 100));
      });
      expect(host.querySelector("form")!.textContent).not.toContain("sent 1,200 knights");

      act(() => {
        row("m3").dispatchEvent(pointer("pointerdown", "touch", 20, 100));
        row("m3").dispatchEvent(pointer("pointermove", "touch", 29, 100));
        vi.advanceTimersByTime(500);
        row("m3").dispatchEvent(pointer("pointerup", "touch", 29, 100));
      });
      expect(host.querySelector("form")!.textContent).not.toContain("sent 1,200 knights");

      act(() => {
        row("m3").dispatchEvent(pointer("pointerdown", "touch", 20, 100));
        vi.advanceTimersByTime(450);
      });
      expect(host.querySelector("form")!.textContent).toContain("sent 1,200 knights");
      const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      act(() => {
        row("m3").dispatchEvent(menu);
        row("m3").dispatchEvent(pointer("pointerup", "touch", 20, 100));
      });
      expect(menu.defaultPrevented).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("links", () => {
  const link = (host_: string) =>
    [...row("m5").querySelectorAll("a")].find((anchor) => new URL(anchor.href).host === host_)!;

  it("opens a Realms site at once, in a new tab", () => {
    expect(link("docs.realms.party").textContent).toBe("docs.realms.party/frontier/expedition");
    act(() => link("docs.realms.party").click());
    expect(opened).toHaveBeenCalledWith(DOCS, "_blank", "noopener,noreferrer");
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  it("asks before leaving Realms, the whole address shown, and opens only on Open", () => {
    act(() => link("www.youtube.com").click());
    const asking = host.querySelector('[role="dialog"]')!;
    expect(asking.getAttribute("aria-label")).toBe(CHAT_WORDS.leavingRealms);
    expect(asking.textContent).toContain(VIDEO);
    expect(opened).not.toHaveBeenCalled();
    act(() => buttonIn(document.body, "Cancel")!.click());
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(opened).not.toHaveBeenCalled();
    act(() => link("www.youtube.com").click());
    act(() => buttonIn(document.body, "Open")!.click());
    expect(opened).toHaveBeenCalledWith(VIDEO, "_blank", "noopener,noreferrer");
  });
});

describe("a conversation's messages", () => {
  it("answers a private message with the floating reply button and touch long-press", async () => {
    act(() => useRealtimeChatStore.getState().actions.openConversation(ALDRIC));
    act(() => replyButtonIn(row("d1"))!.click());
    type("yes, at dawn");
    await send();
    expect(sendDirectMessage).toHaveBeenCalledWith(THREAD, ALDRIC, "yes, at dawn", {
      replyTo: { id: "d1", playerId: ALDRIC, excerpt: "merge armies tomorrow?" },
    });

    vi.useFakeTimers();
    try {
      act(() => {
        row("d1").dispatchEvent(pointer("pointerdown", "touch", 20, 100));
        vi.advanceTimersByTime(450);
      });
      expect(host.querySelector("form")!.textContent).toContain("merge armies tomorrow?");
      act(() => {
        row("d1").dispatchEvent(pointer("pointerup", "touch", 20, 100));
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

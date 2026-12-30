import { configManager } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { sharedWords } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { useConnectionStore } from "@/hooks/store/use-connection-store";
import { useNoticeBandStore } from "@/hooks/store/use-notice-band-store";
import { useAlertsAttention } from "@/pwa/alerts-attention";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { hudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import type { HudMode } from "@/tokens";
import { words } from "@/ui/design-system/kit/words";
import { useEventFeedStore } from "@/ui/features/event-feed/event-feed-store";
import { toast } from "@/ui/features/event-feed/notify";
import { pageNavigation } from "@/utils/page-navigation";

import { buildCaptureHeadline } from "./capture-headline";
import type { Headline } from "./headline-types";
import { NewsBand } from "./news-band";
import { newsBandScreen } from "./news-band-screen";

const held: Array<() => void> = [];
const answer = () => held.splice(0).forEach((let_through) => let_through());
vi.stubGlobal(
  "fetch",
  (url: string) =>
    new Promise<Response>((resolve, reject) => {
      const accounts = new URL(url).searchParams.get("accounts")!.split(",");
      if (accounts.includes("0x5eed0789")) {
        held.push(() => reject(new TypeError("Failed to fetch")));
        return;
      }
      const names: Record<string, string | null> = {
        "0x5eed0154": "jeanchristophemehrcl",
        "0x5eed0292": "Maelis",
        "0x5eed0abc": null,
      };
      held.push(() =>
        resolve(
          Response.json({
            profiles: Object.fromEntries(
              accounts.map((account) => [account, { name: names[account], portrait: null }]),
            ),
          }),
        ),
      );
    }),
);

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  standGameInterfaceInTestPage();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  useConnectionStore.getState().setGlobalStatus("connected");
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useEventFeedStore.setState({ notices: [] });
  useConnectionStore.getState().setGlobalStatus("connected");
});

const draw = (headline: Headline | null, mode: HudMode = "frontier") => {
  const store = new NativeFactStore();
  configManager.setActiveGame(1);
  return act(async () =>
    root.render(
      <GameProvider value={{ store } as never} account={{ address: "0x5eed0292" } as never}>
        <NewsBand headline={headline} mode={mode} />
      </GameProvider>,
    ),
  );
};
const cards = (role: "status" | "alert") => [...document.querySelectorAll<HTMLElement>(`[role="${role}"]`)];
const news = () => cards("status").map((card) => card.textContent ?? "");
const waiting = () => document.querySelector('[role="status"] [aria-busy]');
const named = async (headline: Headline): Promise<string> => {
  await draw(headline);
  expect(news().join()).not.toMatch(/Lord/);
  expect(waiting()).not.toBeNull();
  await act(async () => answer());
  await vi.waitFor(() => expect(waiting()).toBeNull());
  return news()[0]!.replace(/\s+/g, " ");
};

const fell = (player: bigint): Headline => ({
  id: `realm-fall:${player}`,
  type: "realm-fall",
  icon: "realm-fall",
  title: "Xeswet has fallen",
  description: [{ player }, " took it."],
  timestamp: 0,
});

it("names both sides of a capture once identity answers", async () => {
  const line = await named(
    buildCaptureHeadline({
      structureId: 5,
      isHyperstructure: false,
      structureName: "Stolsli",
      previousOwner: 0x5eed0292n,
      newOwner: 0x5eed0154n,
      site: null,
      viewer: null,
      at: 0,
    }),
  );
  for (const said of ["jeanchristophemehrcl", "Stolsli", "Maelis"]) expect(line).toContain(said);
});

it("says a player's name is unavailable when identity's ask fails, and reads the unclaimed rule for one with none", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const failed = await named(fell(0x5eed0789n));
  expect(failed).toContain("—");
  expect(failed).not.toMatch(/Lord/);
  expect(await named(fell(0x5eed0abcn))).toContain("Lord 0abc");
});

const textsIn = (node: UiNode | null | undefined | false): { text: string; color: unknown }[] => {
  if (!node) return [];
  if (node.kind === "text") return [node];
  return node.kind === "box" ? node.children.flatMap(textsIn) : [];
};

it("writes a player's name in the colour of their Aspect", () => {
  const look = hudLook("frontier", true);
  const { node } = newsBandScreen(
    {
      connection: null,
      retryAlerts: null,
      news: [{ id: "1", icon: "realm", eyebrow: "News", title: "Xeswet", line: [{ player: 1n }], lastsMs: 8000 }],
      nameOf: () => ({ state: "named", text: "Maelis", claimed: true }),
      aspectOf: () => 4,
    },
    look,
    390,
  );
  expect(textsIn(node).find(({ text }) => text === "Maelis")?.color).toEqual(look.aspect[4]);
});

it("shows the newest notice under Frontier's news, its kind named, and leaves Blitz's to its strip", async () => {
  await draw(null);
  expect(news()).toEqual([]);
  await act(async () => void toast.error("Army is out of stamina", { description: "Wait for it to rest." }));
  const { refused, done } = sharedWords.alerts.cards.notice;
  expect(news()[0]).toMatch(new RegExp(`^${refused}Army is out of stamina`));
  await act(async () => void toast.success("Sent"));
  expect(news()).toEqual([`${done}Sent`]);
  await draw(null, "blitz");
  expect(news()).toEqual([]);
});

it("follows the stream: nothing while connected, no retry while it retries by itself, one once it gave up", async () => {
  const says = async (status: "connected" | "reconnecting" | "failed" | "outdated") => {
    await act(async () => useConnectionStore.getState().setGlobalStatus(status));
    return cards("alert").map((card) => [card.textContent, card.querySelectorAll("button").length]);
  };
  await draw(null);
  const { reconnecting, connectionLost, retry, newVersion } = words.offlineBanner;
  expect(await says("connected")).toEqual([]);
  expect(await says("reconnecting")).toEqual([[reconnecting, 0]]);
  expect(await says("failed")).toEqual([[`${connectionLost}${retry}`, 1]]);
  expect(await says("outdated")).toEqual([[`${newVersion}${words.settings.reload}`, 1]]);
  const reload = vi.spyOn(pageNavigation, "reload").mockImplementation(() => undefined);
  await act(async () => cards("alert")[0]!.querySelector("button")!.click());
  expect(reload).toHaveBeenCalledWith("new-version");
  reload.mockRestore();
});

it.each(["frontier", "blitz"] as const)(
  "says in a %s match that the alerts of an account that left are still on, and turns them off again when asked",
  async (mode) => {
    const retry = vi.fn(() => useAlertsAttention.setState({ retry: null }));
    await draw(null, mode);
    expect(cards("alert")).toEqual([]);
    await act(async () => useAlertsAttention.setState({ retry }));
    expect(cards("alert").map((card) => card.textContent)).toEqual([`${words.notificationAttention}${words.retry}`]);
    expect(useNoticeBandStore.getState().foot).toBeGreaterThan(0);
    await act(async () => cards("alert")[0]!.querySelector("button")!.click());
    expect(retry).toHaveBeenCalledOnce();
    expect(cards("alert")).toEqual([]);
  },
);

it("stands the lost connection above the news, and says where both end while they stand", async () => {
  const foot = () => useNoticeBandStore.getState().foot;
  await draw(null);
  expect(foot()).toBe(0);
  await act(async () => useConnectionStore.getState().setGlobalStatus("reconnecting"));
  const one = foot();
  expect(one).toBeGreaterThan(100);
  await draw(fell(1n));
  expect(foot()).toBeGreaterThan(one);
  const [lost, told] = [cards("alert")[0]!, cards("status")[0]!];
  expect(lost.compareDocumentPosition(told) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

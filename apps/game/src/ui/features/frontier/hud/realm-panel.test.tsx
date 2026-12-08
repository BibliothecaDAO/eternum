import { aspectName, catalogOrder, rankName } from "@bibliothecadao/types";
import { act } from "react";
import { useTooltipStore } from "@/hooks/store/use-tooltip-store";
import { iconDefinition, orderMeaning } from "@/ui/design-system/icon-meaning";
import { useNamedTips } from "@/ui/design-system/kit/named-tips";
import { REALM_CARD_WORDS } from "@/ui/design-system/kit/words";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The Feed's unread count, as the game's important stories make it; two arrived since it was last read.
vi.mock("@/ui/features/event-feed/quick-feed", async (original) => ({
  ...(await original<typeof import("@/ui/features/event-feed/quick-feed")>()),
  useUnreadImportantCount: (open: boolean) => (open ? 0 : 2),
}));

import { dayClock } from "./day-clock";
import { DayPill } from "./day-pill";
import { FrontierPlaces } from "./frontier-desktop";
import { isTroopStore, STORE_KINDS } from "../stores";
import { RealmCard } from "./realm-card";
import type { StoreReading } from "./status-strip";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const store = (kind: StoreReading["kind"], amount: number, limit?: number): StoreReading => ({
  kind,
  amount,
  limit,
  perHour: limit === undefined ? undefined : 600,
  fullIn: limit === undefined ? undefined : 2 * 3_600,
  tone: "calm",
  flyTarget: `test-${kind}`,
});

const STORES = [
  store("essence", 18_250),
  store("labor", 9_640, 18_000),
  store("wheat", 4_410, 6_000),
  store("troops", 1_200, 6_000),
];

it("says the day and the time left in the top bar, and when the day ends and how long tomorrow lasts on hover", () => {
  const clock = dayClock(
    { dayUnitSeconds: 4 * 3_600, seed: 1n, startMainAt: 0, scheduledEndAt: 21 * 20 * 14_400, endAt: 21 * 20 * 14_400 },
    3_600,
  );
  act(() => root.render(<DayPill clock={clock} />));
  const pill = host.querySelector('[role="timer"]')!;
  expect(pill.getAttribute("aria-label")).toContain(`Day ${clock.day}`);
  expect(pill.querySelector(".frontier-day-pill__day")?.textContent).toBe(`Day ${clock.day}`);
  expect(pill.querySelector(".frontier-day-pill__left")?.textContent).toBeTruthy();
  expect(pill.getAttribute("data-tip")).toMatch(/^Day ends \d\d:\d\d · .+ left · Tomorrow lasts /);
});

it("reads a 24-hour day in hours on the top bar and its hover, as Play does (live-qa-night-1 P3-8)", () => {
  const day = dayClock(
    { dayUnitSeconds: 4 * 3_600, seed: 1n, startMainAt: 0, scheduledEndAt: 21 * 20 * 14_400, endAt: 21 * 20 * 14_400 },
    3_600,
  );
  act(() => root.render(<DayPill clock={{ ...day, secondsLeft: 24 * 3_600, tomorrowSeconds: 24 * 3_600 }} />));
  const pill = host.querySelector('[role="timer"]')!;
  expect(pill.getAttribute("aria-label")).toContain(`Day ${day.day}`);
  expect(pill.textContent).toContain("24h");
  expect(pill.getAttribute("data-tip")).toMatch(/ · Tomorrow lasts 24h$/);
});

it("offers a desktop's four places in order, Settings named, each a panel its press opens and a second press closes", () => {
  const onSurface = vi.fn();
  const places = (surface: "research" | "feed" | "season" | "settings" | null, research = false) => {
    act(() => root.render(<FrontierPlaces surface={surface} onSurface={onSurface} research={research} />));
    return [...host.querySelectorAll("nav button")] as HTMLButtonElement[];
  };
  const closed = places(null, true);
  expect(
    closed.map((button) => [button.textContent?.replace(/\d/g, ""), button.getAttribute("aria-selected")]),
  ).toEqual([
    ["Research", "false"],
    ["Feed", "false"],
    ["Season", "false"],
    ["Settings", "false"],
  ]);
  expect(closed[0].querySelector('[data-shape="diamond"]')).not.toBeNull();
  expect(closed[1].textContent).toContain("2");
  act(() => closed[1].click());
  expect(onSurface).toHaveBeenLastCalledWith("feed");
  const feed = places("feed");
  expect(feed[1].getAttribute("aria-selected")).toBe("true");
  expect(feed[1].textContent).not.toContain("2");
  act(() => feed[1].click());
  expect(onSurface).toHaveBeenLastCalledWith(null);
  act(() => feed[3].click());
  expect(onSurface).toHaveBeenLastCalledWith("settings");
  expect(places("settings")[3].getAttribute("aria-selected")).toBe("true");
});

const NamedTips = () => {
  useNamedTips();
  return null;
};

const orderTip = (anchor: Element) => {
  const tips = createRoot(document.createElement("div"));
  act(() => tips.render(<NamedTips />));
  const over = new MouseEvent("pointerover", { bubbles: true });
  Object.defineProperty(over, "pointerType", { value: "mouse" });
  act(() => anchor.dispatchEvent(over));
  const tip = document.createElement("div");
  const tipRoot = createRoot(tip);
  act(() => tipRoot.render(<>{useTooltipStore.getState().tooltip?.content}</>));
  const shown = {
    line: tip.textContent,
    crest: tip
      .querySelector("img")
      ?.getAttribute("src")
      ?.match(/\/[^/]+\.webp$/)?.[0],
  };
  act(() => tipRoot.unmount());
  act(() => tips.unmount());
  useTooltipStore.getState().setTooltip(null);
  return shown;
};

it("renders the Aspect medallion tinted in the Aspect color, and the Aspect and rank beside the Realm name, its Order only in the tip", () => {
  const onHome = vi.fn();
  act(() =>
    root.render(
      <>
        <RealmCard
          name="Duskbite"
          kind="realm"
          level={0}
          aspect={1}
          orderId={1}
          stores={STORES}
          fragments={0}
          lords={0n}
          onHome={onHome}
        />
      </>,
    ),
  );
  const card = host.querySelector<HTMLElement>(".frontier-realm-card")!;
  const identity = card.querySelector<HTMLButtonElement>(".frontier-realm-card__identity")!;
  expect(identity.querySelector('[data-aspect-mark="1"]')).not.toBeNull();
  expect(identity.querySelector(".frontier-aspect-medallion")?.getAttribute("style")).toContain("--hud-aspect");
  expect(identity.querySelector('img[src*="portraits"]')).toBeNull();
  const sub = card.querySelector(".frontier-realm-card__sub")!;
  expect(sub.textContent).toBe(`${aspectName(1)}${rankName(0)}${REALM_CARD_WORDS.catchUp}`);
  expect(sub.querySelector('[data-realm-aspect="1"] [data-aspect-mark="1"]')).not.toBeNull();
  expect(orderTip(sub.querySelector("[data-realm-aspect]")!)).toEqual({
    line: catalogOrder(1).fullOrderName,
    crest: `/${iconDefinition(orderMeaning(1)).art}.webp`,
  });
  act(() => identity.click());
  expect(onHome).toHaveBeenCalledTimes(1);
});

it("shows every stock with its rate, Fragments opening the shop, and the next rank's Upgrade when the realm can pay", () => {
  const onUpgrade = vi.fn();
  const onShop = vi.fn();
  act(() =>
    root.render(
      <RealmCard
        name="Duskbite"
        kind="realm"
        level={0}
        rankUp={{ name: "City", sending: false, onUpgrade }}
        aspect={1}
        orderId={12}
        stores={STORE_KINDS.map((kind) => store(kind, 0, 6_000))}
        fragments={250}
        lords={320n * 10n ** 18n}
        onShop={onShop}
      />,
    ),
  );
  const card = host.querySelector<HTMLElement>(".frontier-realm-card")!;
  expect(
    [...card.querySelectorAll('[aria-label="Stores"] [data-store]')].map((tile) => tile.getAttribute("data-store")),
  ).toEqual([
    ...STORE_KINDS.filter((kind) => !isTroopStore(kind)),
    "fragments",
    "lords",
    ...STORE_KINDS.filter(isTroopStore),
  ]);
  expect(card.textContent).not.toContain("Pop");
  expect(card.querySelector('[data-store="labor"]')?.textContent).toBe("0+10/min");
  expect(card.querySelector('[data-store="lords"]')?.textContent).toBe("320LORDS");
  expect(card.querySelector('[data-store="fragments"]')?.textContent).toBe("250Shop");
  act(() => card.querySelector<HTMLButtonElement>('[aria-label="Fragments 250"]')!.click());
  expect(onShop).toHaveBeenCalledTimes(1);
  expect(card.querySelector(".frontier-realm-card__next")?.textContent).toBe("Next rank CityUpgrade");
  act(() => card.querySelector<HTMLButtonElement>("[data-realm-castle]")!.click());
  expect(onUpgrade).toHaveBeenCalledTimes(1);

  act(() =>
    root.render(
      <RealmCard
        name="Duskbite"
        kind="realm"
        level={3}
        stores={STORES}
        fragments={null}
        lords={null}
        onShop={onShop}
      />,
    ),
  );
  expect(host.querySelector("[data-realm-castle]")).toBeNull();
  expect(host.querySelector('[data-store="fragments"]')?.textContent).toBe("—Shop");
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="Fragments"]')!.click());
  expect(onShop).toHaveBeenCalledTimes(2);
});

it("locks the next rank, with the price it needs, until the realm can pay it", () => {
  act(() =>
    root.render(
      <RealmCard
        name="Duskbite"
        kind="realm"
        level={2}
        rankUp={{
          name: "Empire",
          need: { of: "labor", amount: 12_000 },
          refusal: "Needs 12,000 Labor, have 9,640",
          sending: false,
        }}
        stores={STORES}
        fragments={null}
        lords={null}
      />,
    ),
  );
  const rankUp = host.querySelector<HTMLElement>("[data-realm-castle]")!;
  expect(rankUp.tagName).toBe("SPAN");
  expect(rankUp.textContent).toBe("Needs 12K");
  expect(rankUp.getAttribute("aria-label")).toBe("Upgrade · Empire: Needs 12,000 Labor, have 9,640");
});

it("says Upgrading on the button while the rank-up is sent, and takes no second press", () => {
  const onUpgrade = vi.fn();
  act(() =>
    root.render(
      <RealmCard
        name="Duskbite"
        kind="realm"
        level={0}
        rankUp={{ name: "City", sending: true, onUpgrade }}
        stores={STORES}
        fragments={null}
        lords={null}
      />,
    ),
  );
  const rankUp = host.querySelector<HTMLButtonElement>("[data-realm-castle]")!;
  expect([rankUp.tagName, rankUp.textContent, rankUp.disabled]).toEqual(["BUTTON", "Upgrading…", true]);
  act(() => rankUp.click());
  expect(onUpgrade).not.toHaveBeenCalled();
});

it("shows the LORDS being read, then their amount, or says the read had no answer", () => {
  const lordsLabel = (lords: "reading" | "failed" | bigint) => {
    act(() =>
      root.render(<RealmCard name="Duskbite" kind="realm" level={1} stores={STORES} fragments={null} lords={lords} />),
    );
    const cell = host.querySelector('[data-store="lords"] [aria-label]')!;
    return [cell.textContent, cell.getAttribute("aria-label")];
  };
  expect(lordsLabel("reading")).toEqual(["LORDS", "LORDS: loading wallet…"]);
  expect(host.querySelector('[data-store="lords"] .ui-spinner')).not.toBeNull();
  expect(lordsLabel("failed")).toEqual(["—Failed", "LORDS: could not load wallet"]);
  expect(lordsLabel(1_000n * 10n ** 18n)).toEqual(["1KLORDS", "LORDS 1K"]);
  expect(lordsLabel((10n ** 18n * 9n) / 10n)).toEqual(["0.9LORDS", "LORDS 0.9"]);
  expect(host.querySelector('[data-store="lords"] .ui-spinner')).toBeNull();
});

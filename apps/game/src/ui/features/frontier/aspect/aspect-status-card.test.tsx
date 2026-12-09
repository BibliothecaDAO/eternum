import { formatExact } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { words } from "@/ui/design-system/kit/words";

import { AspectStatusCard } from "./aspect-status-card";
import { heraldBaneBadge, TRIUMPH_ICONS, type AspectCardData, type AspectStatusBadge } from "./aspect-status-model";

const BADGES: readonly AspectStatusBadge[] = [
  {
    kind: "boon",
    label: words.triumph.activeChip("Second Wind", "7h"),
    detail: "Stamina +50% · 7h left",
    icon: TRIUMPH_ICONS[2],
  },
  { kind: "scheduled", label: words.triumph.scheduledChip("Pale Moon"), detail: "Tomorrow", icon: TRIUMPH_ICONS[3] },
  heraldBaneBadge({ kind: "team", source: 3, lifted: false }, "7h")!,
];

const CARD: AspectCardData = {
  aspectId: 1,
  height: 6_400,
  finishHeight: 10_000,
  stage: 4,
  stages: 5,
  members: 389,
  own: true,
  altar: { charge: 680, threshold: 1_000 },
  badges: BADGES,
  triumphs: [],
};

const hosts: HTMLElement[] = [];

afterEach(() => {
  hosts.splice(0).forEach((host) => host.remove());
});

const mount = async (card: AspectCardData) => {
  const host = document.createElement("div");
  document.body.append(host);
  hosts.push(host);
  const root = createRoot(host);
  await act(async () => root.render(<AspectStatusCard card={card} />));
  return host;
};

const press = async (button: Element) => {
  await act(async () => (button as HTMLButtonElement).click());
};

it("shows each Triumph and Bane as a chip that names itself and opens its line on a tap", async () => {
  const host = await mount(CARD);
  const chips = [...host.querySelectorAll("[data-aspect-badges] button")];

  expect(chips.map((chip) => chip.getAttribute("aria-label"))).toEqual(BADGES.map((badge) => badge.label));
  expect(chips.map((chip) => chip.getAttribute("data-badge-kind"))).toEqual(["boon", "scheduled", "bane"]);

  const bane = chips[2]!;
  await press(bane);
  expect(bane.getAttribute("aria-expanded")).toBe("true");
  expect(bane.parentElement?.querySelector('[role="tooltip"]')?.textContent).toBe(
    `${BADGES[2]!.label}${BADGES[2]!.detail}`,
  );

  await press(bane);
  expect(bane.getAttribute("aria-expanded")).toBe("false");
});

it("rings the Aspect's mark with its altar charge and says the charge on a tap", async () => {
  const host = await mount(CARD);
  const ring = host.querySelector("[data-aspect-bane-bar]")!;

  expect(ring.getAttribute("aria-label")).toBe(words.seasonBoard.altarLine(680, 1_000));
  expect((ring as HTMLElement).style.getPropertyValue("--charge")).toBe("68%");

  await press(ring);
  expect(ring.getAttribute("aria-expanded")).toBe("true");
  expect(ring.parentElement?.querySelector('[role="tooltip"]')?.textContent).toBe(
    `${words.seasonBoard.altar}${words.seasonBoard.altarCharge(680, 1_000)}`,
  );
});

it("draws no ring and no chips when the Aspect has no altar and nothing acts on it", async () => {
  const host = await mount({ ...CARD, altar: null, badges: [] });

  expect(host.querySelector("[data-aspect-bane-bar]")).toBeNull();
  expect(host.querySelector("[data-aspect-badges]")).toBeNull();
});

it("leaves the goal and the stage to the race, not to each card's words", async () => {
  const host = await mount(CARD);

  expect(host.textContent).toContain(formatExact(6_400));
  expect(host.textContent).not.toContain(`${words.of} ${formatExact(10_000)}`);
  expect(host.textContent).not.toContain(words.aspectPage.stage(4, 5));
});

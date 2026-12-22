import { formatExact, sharedWords } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { words } from "@/ui/design-system/kit/words";

import { AspectStatusCard } from "./aspect-status-card";
import { facesInForce } from "../day/boon-face";
import type { AspectCardData } from "./aspect-status-model";

const EFFECTS = facesInForce({ boon: "Traveller", banes: [{ kind: "Hunter" }, { kind: "Warrior" }] });

const CARD: AspectCardData = {
  aspectId: 1,
  height: 6_400,
  finishHeight: 10_000,
  members: 389,
  own: true,
  altar: { charge: 680, threshold: 1_000 },
  effects: EFFECTS,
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

it("shows the Boon and each Bane as a chip that names itself on a tap", async () => {
  const host = await mount(CARD);
  const chips = [...host.querySelectorAll("[data-aspect-badges] button")];
  const { Traveller, Hunter, Warrior } = sharedWords.boons;

  expect(chips.map((chip) => chip.getAttribute("aria-label"))).toEqual([Traveller.boon, Hunter.bane, Warrior.bane]);
  expect(chips.map((chip) => chip.getAttribute("data-badge-kind"))).toEqual(["boon", "bane", "bane"]);

  const bane = chips[2]!;
  await press(bane);
  expect(bane.getAttribute("aria-expanded")).toBe("true");
  expect(bane.parentElement?.querySelector('[role="tooltip"]')?.textContent).toBe(Warrior.bane);

  await press(bane);
  expect(bane.getAttribute("aria-expanded")).toBe("false");
});

it("rings the Aspect's mark with its altar charge and says the charge on a tap", async () => {
  const host = await mount(CARD);
  const ring = host.querySelector("[data-aspect-altar-bar]")!;

  expect(ring.getAttribute("aria-label")).toBe(words.seasonBoard.altarLine(680, 1_000));
  expect((ring as HTMLElement).style.getPropertyValue("--charge")).toBe("68%");

  await press(ring);
  expect(ring.getAttribute("aria-expanded")).toBe("true");
  expect(ring.parentElement?.querySelector('[role="tooltip"]')?.textContent).toBe(
    `${words.seasonBoard.altar}${words.seasonBoard.altarCharge(680, 1_000)}`,
  );
});

it("draws no ring and no chips when the Aspect has no altar and nothing acts on it", async () => {
  const host = await mount({ ...CARD, altar: null, effects: [] });

  expect(host.querySelector("[data-aspect-altar-bar]")).toBeNull();
  expect(host.querySelector("[data-aspect-badges]")).toBeNull();
});

it("lights the bar to the height and leaves the goal to the race, not to each card's words", async () => {
  const host = await mount(CARD);

  expect(host.textContent).toContain(formatExact(6_400));
  expect(host.textContent).not.toContain(`${words.of} ${formatExact(10_000)}`);
  expect(host.querySelector<HTMLElement>("[data-aspect-rise]")?.style.getPropertyValue("--rise")).toBe("64%");
});

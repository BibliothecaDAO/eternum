import { expect, it } from "vitest";

import { oneEntryAtATime } from "./one-entry";

const walksInTwoSteps = () => {
  const told: string[] = [];
  const walks: (() => void)[] = [];
  const entries = oneEntryAtATime(async (name: string, isWanted) => {
    told.push(`${name} prepares`);
    await new Promise<void>((resolve) => void walks.push(resolve));
    told.push(isWanted() ? `${name} stands` : `${name} was overtaken`);
  });
  const arrives = async (walk: number, arrival: Promise<void>) => {
    walks[walk]!();
    await arrival;
  };
  return { told, entries, arrives };
};

it("prepares a place once when its page is mounted again on the way, and both arrive", async () => {
  const { told, entries, arrives } = walksInTwoSteps();
  const [first, again] = [entries.enter("home"), entries.enter("home")];
  await arrives(0, first);
  await again;
  expect(told).toEqual(["home prepares", "home stands"]);
});

it("lets only the newest entry stand, even when the player comes back to the first place", async () => {
  const { told, entries, arrives } = walksInTwoSteps();
  const [left, passed, back] = [entries.enter("home"), entries.enter("shop"), entries.enter("home")];
  await arrives(0, left);
  await arrives(1, passed);
  await arrives(2, back);
  expect(told).toEqual([
    "home prepares",
    "shop prepares",
    "home prepares",
    "home was overtaken",
    "shop was overtaken",
    "home stands",
  ]);
});

it("starts over after an entry was given up, and after one arrived", async () => {
  const { told, entries, arrives } = walksInTwoSteps();
  const givenUp = entries.enter("home");
  entries.giveUp();
  const arrived = entries.enter("home");
  await arrives(0, givenUp);
  await arrives(1, arrived);
  void entries.enter("home");
  expect(told).toEqual(["home prepares", "home prepares", "home was overtaken", "home stands", "home prepares"]);
});

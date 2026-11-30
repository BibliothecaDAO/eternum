import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import {
  fightConfirmed,
  fightPlays,
  holdFightResults,
  releaseFightResults,
  skipFightPlayback,
  useFightResultsHeld,
} from "./fight-playback";

let host: HTMLDivElement;
let root: Root;

const Probe = ({ armyId }: { armyId?: number }) => <output>{String(useFightResultsHeld(armyId))}</output>;
const held = () => host.textContent === "true";
const settle = () => act(async () => undefined);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  root = createRoot(host);
  act(() => root.render(<Probe />));
});

afterEach(() => {
  act(() => skipFightPlayback());
  act(() => root.unmount());
});

it("holds a fight's results from the send until its clips and effects have played, past its confirmation", async () => {
  act(() => holdFightResults(5));
  expect(held()).toBe(true);
  let played!: () => void;
  act(() => fightPlays(5, new Promise<void>((resolve) => (played = resolve))));
  act(() => fightConfirmed(5));
  expect(held()).toBe(true);
  played();
  await settle();
  expect(held()).toBe(false);
});

it("lets the results show at the confirmation when no fight was drawn to play", () => {
  act(() => holdFightResults(6));
  act(() => fightConfirmed(6));
  expect(held()).toBe(false);
});

it("lets the results show at once when the attack was not sent, or when the player taps", () => {
  act(() => holdFightResults(7));
  act(() => releaseFightResults(7));
  expect(held()).toBe(false);
  act(() => holdFightResults(8));
  act(() => skipFightPlayback());
  expect(held()).toBe(false);
});

it("holds nothing for a fight the player did not send, and keeps each army's hold its own", () => {
  act(() => fightPlays(9, new Promise<void>(() => undefined)));
  expect(held()).toBe(false);
  act(() => root.render(<Probe armyId={11} />));
  act(() => holdFightResults(10));
  expect(held()).toBe(false);
  act(() => holdFightResults(11));
  expect(held()).toBe(true);
});

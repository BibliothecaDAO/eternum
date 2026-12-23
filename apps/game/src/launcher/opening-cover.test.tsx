import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it } from "vitest";

import { useCover, useOpeningCover } from "./opening-cover";
import { leaveLand, type PlaceName, useStandingPlace } from "./standing";

const root = createRoot(document.createElement("div"));
const show = (page: JSX.Element | null) => act(async () => root.render(page));
afterEach(async () => {
  await show(null);
  useStandingPlace.setState(useStandingPlace.getInitialState());
});

const Covered = ({ by }: { by: string | null }) => {
  useCover(by);
  return null;
};

const Page = ({ gate, chunk }: { gate: string | null; chunk: boolean }) => (
  <>
    <Covered by={gate} />
    {chunk && <Covered by="opening" />}
  </>
);

const cover = () => document.documentElement.dataset.bootCover;

it("keeps the opening screen until everything that asked for it is done", async () => {
  await show(<Page gate="opening" chunk />);
  await show(<Page gate="opening" chunk={false} />);
  expect(cover()).toBe("opening");
  await show(<Page gate={null} chunk={false} />);
  expect(cover()).toBeUndefined();
});

it.each(["failed", "blocked"])(
  "keeps saying the game is %s while another part still loads, and after it",
  async (trouble) => {
    await show(<Page gate={trouble} chunk />);
    expect(cover()).toBe(trouble);
    await show(<Page gate={trouble} chunk={false} />);
    expect(cover()).toBe(trouble);
  },
);

const Opening = ({ name }: { name: PlaceName }) => {
  useOpeningCover(name);
  return null;
};
const open = (name: PlaceName) =>
  show(
    <MemoryRouter>
      <Opening name={name} />
    </MemoryRouter>,
  );
const way = () => document.documentElement.dataset.way;

it("says Going home while home opens after a match and until its picture has faded, and nowhere else", async () => {
  await open("home");
  expect([cover(), way()]).toEqual(["opening", undefined]);
  await show(null);
  await leaveLand();
  await open("islands");
  expect([cover(), way()]).toEqual(["opening", undefined]);
  await open("home");
  expect([cover(), way()]).toEqual(["opening", "home"]);
  await act(async () => useStandingPlace.setState({ drawn: true }));
  expect([cover(), way()]).toEqual([undefined, "home"]);
  await show(null);
  expect([cover(), way()]).toEqual([undefined, undefined]);
});

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { useCover, useOpeningCover } from "./opening-cover";
import { leaveLand, useStandingPlace } from "./standing";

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

const Opening = () => {
  useOpeningCover();
  return null;
};

it("covers the first place alone: once one has opened, a place that loads or fails keeps the mist", async () => {
  await show(<Opening />);
  expect(cover()).toBe("opening");
  await act(async () => useStandingPlace.setState({ trouble: "failed" }));
  expect(cover()).toBe("failed");
  await act(async () => useStandingPlace.setState({ trouble: null, opened: true, drawn: true }));
  await leaveLand();
  expect(cover()).toBeUndefined();
  await act(async () => useStandingPlace.setState({ trouble: "failed" }));
  expect(cover()).toBeUndefined();
});

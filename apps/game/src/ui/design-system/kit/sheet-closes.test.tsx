import { act, type ReactNode, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { sheetsInHistory, sheetsSteppedBack } from "@/testing/sheet-history";
import { pushPage } from "@/utils/page-layers";
import { useSheetCloses } from "./sheet-closes";

const Layer = ({ onClose = () => {} }: { onClose?: () => void }) => {
  useSheetCloses(onClose);
  return null;
};

let root: Root;

const show = (...layers: ReactNode[]) => act(() => root.render(<>{layers}</>));
const lower = <Layer key="lower" />;
const upper = <Layer key="upper" />;

const pressEscape = () => {
  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  act(() => void document.body.dispatchEvent(escape));
  return escape;
};

const openPage = (page: object) => {
  window.history.pushState(page, "");
  return page;
};

beforeEach(() => {
  root = createRoot(document.createElement("div"));
});

afterEach(async () => {
  act(() => root.unmount());
  await sheetsSteppedBack();
});

it("takes the Escape that closes it, so the same press backs out of nothing else", () => {
  const onClose = vi.fn();
  show(<Layer key="only" onClose={onClose} />);
  expect(pressEscape().defaultPrevented).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("closes only the topmost stacked sheet on Escape", () => {
  const closeLower = vi.fn();
  const closeUpper = vi.fn();
  const under = <Layer key="lower" onClose={closeLower} />;
  show(under, <Layer key="upper" onClose={closeUpper} />);
  pressEscape();
  expect([closeLower.mock.calls.length, closeUpper.mock.calls.length]).toEqual([0, 1]);
  show(under);
  pressEscape();
  expect([closeLower.mock.calls.length, closeUpper.mock.calls.length]).toEqual([1, 1]);
});

it("leaves no entry of its own when two stacked sheets close back to back, so one system back leaves the page", async () => {
  const page = openPage({ page: "under the sheets" });
  show(lower, upper);
  expect(sheetsInHistory()).toHaveLength(2);
  show(lower);
  show();
  await vi.waitFor(() => expect(window.history.state).toEqual(page));
});

it("opens a sheet on the page's own entry when it mounts while two closed sheets still step back", async () => {
  const page = openPage({ page: "under the sheets" });
  const closeLater = vi.fn();
  const browserBack = window.history.back.bind(window.history);
  const back = vi.spyOn(window.history, "back").mockImplementationOnce(() => {
    browserBack();
    show(<Layer key="later" onClose={closeLater} />);
  });
  show(lower, upper);
  show();
  await vi.waitFor(() => expect(window.history.state).toMatchObject({ ...page, kitSheets: [expect.anything()] }));
  expect(closeLater).not.toHaveBeenCalled();
  back.mockRestore();

  act(() => window.history.back());
  await vi.waitFor(() => expect(closeLater).toHaveBeenCalledTimes(1));
  expect(window.history.state).toEqual(page);
});

it("lets a page pushed in the press that closes a sheet take over the sheet's entry, so one back returns under it", async () => {
  const page = openPage({ page: "under the sheet" });
  const pageUrl = window.location.pathname;
  const pushed = vi.fn();
  show(lower);
  show();
  pushPage("/the-next-place", pushed);
  expect([window.location.pathname, window.history.state, pushed.mock.calls.length]).toEqual([
    "/the-next-place",
    {},
    1,
  ]);

  act(() => window.history.back());
  await vi.waitFor(() => expect(window.location.pathname).toBe(pageUrl));
  expect(window.history.state).toEqual(page);
});

it("holds a page pushed while a closed sheet still steps back until the step has landed, so the push is not lost", async () => {
  const page = openPage({ page: "under the sheet" });
  const pageUrl = window.location.pathname;
  const entriesUpToThePage = window.history.length;
  const pushed = vi.fn();
  const browserBack = window.history.back.bind(window.history);
  const back = vi.spyOn(window.history, "back").mockImplementationOnce(() => {
    browserBack();
    pushPage("/the-next-place", pushed);
  });
  show(lower);
  show();
  await vi.waitFor(() => expect(pushed).toHaveBeenCalledTimes(1));
  expect([window.location.pathname, window.history.state, window.history.length]).toEqual([
    "/the-next-place",
    {},
    entriesUpToThePage + 1,
  ]);
  back.mockRestore();

  act(() => window.history.back());
  await vi.waitFor(() => expect(window.location.pathname).toBe(pageUrl));
  expect(window.history.state).toEqual(page);
});

it("closes on the system back, which leaves the page under it where it was", async () => {
  const page = openPage({ page: "under the sheet" });
  const onClose = vi.fn();
  show(<Layer key="only" onClose={onClose} />);
  expect(sheetsInHistory()).toHaveLength(1);
  act(() => window.history.back());
  await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(window.history.state).toEqual(page);
});

it("steps back off its history entry once when it closes in the tick it opened, even under React's double mount", async () => {
  const page = openPage({ page: "under the sheet" });
  const back = vi.spyOn(window.history, "back");
  act(() => root.render(<StrictMode>{lower}</StrictMode>));
  act(() => root.render(<StrictMode>{null}</StrictMode>));
  await vi.waitFor(() => expect(window.history.state).toEqual(page));
  expect(back).toHaveBeenCalledTimes(1);
  back.mockRestore();
});

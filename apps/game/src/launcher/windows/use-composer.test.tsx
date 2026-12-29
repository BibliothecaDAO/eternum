import { messageContentSchema } from "@bibliothecadao/types";
import * as Schema from "effect/Schema";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { windowBanner, smallWindow } from "./small-window";
import { useComposer } from "./use-composer";
import { useSmallWindow } from "./window-slot";

const ROOM = "Global";
const FIELD = `${words.chat.message} ${ROOM}`;
const send = vi.fn<(content: string) => Promise<void>>();
let page: Awaited<ReturnType<typeof openWindowInTestPage>>;

const Room = () => {
  const composer = useComposer({
    conversation: ROOM,
    to: ROOM,
    players: [{ name: "Aldric" }, { name: "Boris" }],
    disabled: false,
    answered: null,
    forgetAnswered: () => {},
    send,
  });
  useSmallWindow(
    smallWindow({ banner: windowBanner("sealed-dispatch", "mail"), title: ROOM, close: () => {}, body: composer }),
  );
  return null;
};

const key = (pressed: string) =>
  act(async () => {
    page.field(FIELD)!.dispatchEvent(new KeyboardEvent("keydown", { key: pressed, bubbles: true, cancelable: true }));
  });

beforeEach(async () => {
  send.mockReset().mockResolvedValue();
  page = await openWindowInTestPage(<Room />);
});
afterEach(() => page.close());

it("offers names again in the message after the one a name was picked in", async () => {
  await page.type(FIELD, "@Al");
  expect(page.text()).toContain("Aldric");
  await key("Enter");
  expect(page.text()).not.toContain("Aldric");
  await key("Enter");
  expect(send).toHaveBeenCalledWith("@Aldric", undefined);
  await page.type(FIELD, "@Bo");
  expect(page.text()).toContain("Boris");
});

it("keeps the names put away while the same one is typed, and offers them for a new one", async () => {
  await page.type(FIELD, "@A");
  await key("Escape");
  await page.type(FIELD, "@Al");
  expect(page.text()).not.toContain("Aldric");
  await page.type(FIELD, "");
  await page.type(FIELD, "@Al");
  expect(page.text()).toContain("Aldric");
});

it("keeps the field a phone types into while the names open above it and close", async () => {
  const typedInto = page.field(FIELD)!;
  typedInto.focus();
  await page.type(FIELD, "@Al");
  expect([page.text().includes("Aldric"), document.activeElement === typedInto]).toEqual([true, true]);
  await page.type(FIELD, "@Al ");
  expect([page.text().includes("Aldric"), document.activeElement === typedInto]).toEqual([false, true]);
});

it("takes exactly as many letters as the chat keeps", () => {
  const most = Number(page.field(FIELD)!.getAttribute("maxlength"));
  const isKept = Schema.is(messageContentSchema);
  expect([isKept("a".repeat(most)), isKept("a".repeat(most + 1))]).toEqual([true, false]);
});

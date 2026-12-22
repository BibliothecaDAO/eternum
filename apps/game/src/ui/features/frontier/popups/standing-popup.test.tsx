import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it } from "vitest";

import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { words } from "@/ui/design-system/kit/words";

import { StandingPopup } from "./standing-popup";

beforeEach(standGameInterfaceInTestPage);

const openPopup = (action?: { label: string; press: () => void }) => {
  const closed: string[] = [];
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <StandingPopup
        prompt="invite-popup"
        title={words.invitePopupTitle}
        painting="season-citadel"
        focus={[0.5, 0.3]}
        medal="fragment"
        lines={[{ text: words.referrals.reward }]}
        action={action}
        close={() => closed.push("closed")}
      />,
    ),
  );
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"][data-standing-popup="invite-popup"]');
  return {
    closed,
    dialog,
    buttons: () => [...dialog()!.querySelectorAll("button")],
    unmount: () => act(() => root.unmount()),
  };
};

it("offers to put the question off, then its one action, over the game", () => {
  const pressed: string[] = [];
  const popup = openPopup({ label: words.referrals.invite, press: () => pressed.push("invited") });
  expect(popup.dialog()!.textContent).toContain(words.referrals.reward);
  expect(popup.buttons().map((button) => button.textContent)).toEqual([words.notNow, words.referrals.invite]);
  popup.buttons()[1]!.click();
  expect([pressed, popup.closed]).toEqual([["invited"], []]);
  popup.buttons()[0]!.click();
  expect(popup.closed).toEqual(["closed"]);
  popup.unmount();
  expect(popup.dialog()).toBeNull();
});

it("closes on its one OK when it asks nothing, and on Escape", () => {
  const popup = openPopup();
  expect(popup.buttons().map((button) => button.textContent)).toEqual([words.ok]);
  popup.buttons()[0]!.click();
  document.activeElement!.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  expect(popup.closed).toEqual(["closed", "closed"]);
  popup.unmount();
});

import { expect, it } from "vitest";

import { linkWalletHref } from "@/shell/profile/settings-route";

import { windowAt } from "./window-address";

const at = (address: string) => {
  const { pathname, search, hash } = new URL(address, "https://realms.test");
  return windowAt({ pathname, search, hash });
};

it("returns a player who came to link a wallet to where they were", () => {
  expect(at(linkWalletHref("/shop?chest=1"))).toMatchObject({ next: "/shop?chest=1" });
});

it.each(["/", "/profile", "/profile#wallet", "/season", "/shop"])("opens no window at a place: %s", (address) =>
  expect(at(address)).toBeNull(),
);

it.each([
  ["/terms", "terms"],
  ["/terms/", "terms"],
  ["/privacy", "privacy"],
  ["/credits", "credits"],
  ["/pre-registration", "preregistration-rules"],
  ["/account/delete", "account-delete"],
])("opens the page to read at %s", (address, page) => expect(at(address)).toEqual({ kind: "reading", page }));

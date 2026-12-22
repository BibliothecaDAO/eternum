import { expect, it } from "vitest";

import { linkWalletHref } from "@/shell/profile/settings-route";

import { windowAt } from "./window-address";

const at = (address: string) => {
  const { pathname, search, hash } = new URL(address, "https://realms.test");
  return windowAt({ pathname, search, hash });
};

it.each([
  ["/chat", { kind: "chat" }],
  ["/scroll", { kind: "news" }],
  ["/profile#settings", { kind: "settings", part: "menu" }],
  ["/profile#devices", { kind: "settings", part: "devices" }],
  ["/profile#delete-account", { kind: "settings", part: "deletion" }],
  [linkWalletHref("/shop?chest=1"), { kind: "prizes", next: "/shop?chest=1" }],
])("opens the small window an address names: %s", (address, shown) => expect(at(address)).toEqual(shown));

it.each(["/", "/profile", "/profile#wallet", "/season", "/shop"])("opens no window at a place: %s", (address) =>
  expect(at(address)).toBeNull(),
);

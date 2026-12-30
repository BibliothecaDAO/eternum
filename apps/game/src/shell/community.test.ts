import { REALMS_X_TAG, REALMS_X_URL } from "@realms-world/chain";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { DOCS_ADDRESS } from "@/config/app-address";

import { communityPlace, HOW_TO_PLAY_BY_MODE, X_HANDLE } from "./community";
import { twitterTemplates } from "@/ui/shared/lib/x-share-messages";

// That no surface writes the account by hand is checked repository-wide: scripts/check-realms-x-account.mjs.
describe("the realm's X account", () => {
  it("is the canonical one, on the footer and in every share message", () => {
    expect(communityPlace("X").href).toBe(REALMS_X_URL);
    expect(X_HANDLE).toBe(REALMS_X_TAG);
    for (const template of Object.values(twitterTemplates)) expect(template).toContain(REALMS_X_TAG);
  });
});

const DOCS_PAGES = join(__dirname, "../../../game-docs/docs/pages/");

const pageOf = (guide: string) => {
  const path = guide.slice(DOCS_ADDRESS.length + 1);
  return join(DOCS_PAGES, `${path === "" || path.endsWith("/") ? `${path}index` : path}.mdx`);
};

it.each(Object.entries(HOW_TO_PLAY_BY_MODE))("opens %s's guide, a page the docs site serves", (_, guide) => {
  expect(guide.startsWith(`${DOCS_ADDRESS}/`)).toBe(true);
  expect(existsSync(pageOf(guide))).toBe(true);
});

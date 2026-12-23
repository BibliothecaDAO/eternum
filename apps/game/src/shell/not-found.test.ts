import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { HUD_QUERIES } from "@/tokens";
import { REALMS_MARK } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { appIdentity, appIdentityHtml } from "../../build/app-identity-html";

it("keeps public/404.html and index.html in step with their words, the brand mark and the desktop size", () => {
  const notFound = readFileSync("public/404.html", "utf8");
  const indexHtml = readFileSync("index.html", "utf8");
  const viteConfig = readFileSync("vite.config.ts", "utf8");
  expect(notFound).toContain(`<img src="${REALMS_MARK.lettered}"`);
  expect(notFound).toContain(`<h1>${words.appState.nothingHere}</h1>`);
  expect(notFound).toContain(`<p>${words.appState.nothingHereLine}</p>`);
  expect(notFound).toContain(`<a href="/">${words.app.play}</a>`);
  expect(indexHtml).toContain('<img src="%BOOT_LOCKUP_SRC%"');
  expect(viteConfig).toContain("appIdentityHtml(identity)");
  const identity = appIdentity(false);
  const plugin = appIdentityHtml(identity);
  expect(plugin.transformIndexHtml.order).toBe("pre");
  const transformed = plugin.transformIndexHtml.handler(indexHtml);
  expect(transformed).not.toMatch(/%[A-Z_]+%/);
  expect(viteConfig).toContain("description: identity.description");
  expect(transformed).toContain(`<meta name="description" content="${identity.description}" />`);
  expect(transformed).toContain(`<meta property="og:description" content="${identity.description}" />`);
  expect(transformed).toContain(`<img src="${REALMS_MARK.lettered}" alt="Realms" class="boot-shell__mark"`);
  expect(transformed).toContain(`media="${HUD_QUERIES.desktop}"`);
  expect(transformed).toContain(`data-way="in">${words.doorway.loadingRealm}</p>`);
  expect(transformed).toContain(`data-way="home">${words.doorway.goingHome}</p>`);
  expect(transformed.replace(/\s+/g, " ")).toContain(`data-when="blocked"> ${words.doorway.graphicsBlocked} </p>`);
  expect(transformed).toContain(`data-when="failed">${words.launcherHome.tryAgain}</a>`);
});

it("offers nothing to press on the opening screen while it loads, and Try again alone once it failed", () => {
  const page = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
  const presses = [...page.querySelectorAll("#boot-shell :is(a, button, input, [onclick], [tabindex], [role=button])")];
  expect(presses.map((press) => [press.textContent, press.getAttribute("data-when")])).toEqual([
    [words.launcherHome.tryAgain, "failed"],
  ]);
});

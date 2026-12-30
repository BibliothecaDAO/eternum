// @vitest-environment node
import { readFileSync } from "node:fs";
import { isValidElement } from "react";
import { createRoutesFromChildren, matchRoutes, type RouteObject } from "react-router-dom";
import { describe, expect, it } from "vitest";

import {
  ANDROID_APP_MANIFEST,
  ASSET_LINKS_FILE,
  assetLinksStatements,
  readAndroidAppManifest,
} from "../build/asset-links";
import { parseShellRoutes } from "../scripts/shell-routes.mjs";
import { appRoutes, RETIRED_REDIRECTS, RetiredRedirect } from "./app";
import { OverOneGatesPage } from "./launcher/gate/gates-page";
import { LinkPlace } from "./launcher/invite/link-place";
import { PlacePage } from "./launcher/place-page";
import { GAMES_PATH, isPlaceAddress } from "./launcher/places-route";
import { ResultsPage } from "./launcher/results-page";
import { windowAt } from "./launcher/windows/window-address";
import iosApp from "../../ios/capacitor.config";

/**
 * Cloudflare Pages answers a full page load, such as an OAuth return, with the app shell only where `_redirects`
 * rewrites the path to it; any other path, a missing asset included, gets the 404 page. These tests hold the hosting
 * files to the router: every page loads directly, and nothing that is not a page does.
 */

const NOT_FOUND_PATH = "/*";

const routes = createRoutesFromChildren(appRoutes());

const readHostingFile = (name: string) => readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");

/** A Pages path pattern: `:name` matches one segment, `*` matches the rest of the path. */
const matchesPagesPattern = (pattern: string, path: string) => {
  const source = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/:\w+/g, "[^/]+")
    .replace(/\*/g, ".*");
  return new RegExp(`^${source}$`).test(path);
};

/** The shell's pages as the deploy check reads them too (scripts/shell-routes.mjs): one parser, one list. */
const shellRewrites = parseShellRoutes(readHostingFile("_redirects"));

const headerBlocks = readHostingFile("_headers").split(/\n(?=\/)/);

const noCachePaths = headerBlocks
  .filter((block) => /Cache-Control:\s*no-cache/i.test(block))
  .map((block) => block.split("\n")[0].trim());

/** The headers `_headers` gives the path, from every block whose pattern matches it. */
const headersFor = (path: string) =>
  headerBlocks
    .filter((block) => matchesPagesPattern(block.split("\n")[0].trim(), path))
    .flatMap((block) => block.split("\n").slice(1))
    .map((line) => line.trim());

/** `/` is the shell's own file, first on the list; every other page reaches it only through a rewrite. */
const servesShell = (path: string) => shellRewrites.some((pattern) => matchesPagesPattern(pattern, path));

const joinPath = (parent: string, path: string) => (path.startsWith("/") ? path : `${parent}/${path}`);

/** Every full path the router renders a page for, `:param` and `/*` included; the not-found catch-all is not a page. */
const routerPaths = (children: RouteObject[], parent = ""): string[] =>
  children.flatMap((route) => {
    const path = route.path === undefined ? parent : joinPath(parent, route.path);
    const own = route.path === undefined && !route.index ? [] : [path || "/"];
    return [...own, ...routerPaths(route.children ?? [], path)];
  });

const retired: readonly (readonly [string, string])[] = RETIRED_REDIRECTS;
const retiredSources = retired.map(([path]) => path);

const pagePaths = [...new Set(routerPaths(routes))].filter(
  (path) => path !== NOT_FOUND_PATH && !retiredSources.includes(path),
);

const redirectSources = readHostingFile("_redirects")
  .split("\n")
  .map((line) => line.trim().split(/\s+/)[0])
  .filter((from) => from?.startsWith("/"));

const retiredRedirects = readHostingFile("_redirects")
  .split("\n")
  .map((line) => line.trim().split(/\s+/))
  .filter(([from, to, status]) => from?.startsWith("/") && to?.startsWith("/") && status === "301")
  .map(([from, to]) => [from, to]);

/** URLs a pattern matches. A router splat also matches nothing, which a Pages splat does not, so both are sampled. */
const sampleUrls = (pattern: string) => {
  const filled = pattern.replace(/:\w+/g, "x");
  if (!filled.endsWith("/*")) return [filled];
  const base = filled.slice(0, -2);
  return [base || "/", `${base}/x`, `${base}/x/x`];
};

const isPage = (path: string) => {
  if (windowAt({ pathname: path, search: "", hash: "" }) !== null) return true;
  const leaf = matchRoutes(routes, path)?.at(-1)?.route;
  return leaf !== undefined && leaf.path !== "*";
};

const elementsOf = (url: string) =>
  matchRoutes(routes, url)?.flatMap(({ route: { element } }) => (isValidElement(element) ? [element.type] : [])) ?? [];

const isDrawnUnderTheGatesPage = (url: string) => elementsOf(url).includes(OverOneGatesPage);

const PLACE_ELEMENTS: readonly unknown[] = [PlacePage, LinkPlace, ResultsPage];

const isDrawnAsPlace = (url: string) => {
  if (url === GAMES_PATH) return isDrawnUnderTheGatesPage(url);
  const element = matchRoutes(routes, url)?.at(-1)?.route.element;
  return isValidElement(element) && PLACE_ELEMENTS.includes(element.type);
};

it("knows as a place's address each page the router draws as a place, and no other", () => {
  const urls = pagePaths.flatMap(sampleUrls);
  expect(urls.filter(isDrawnAsPlace)).toContain("/season");
  expect(urls.filter(isPlaceAddress)).toEqual(urls.filter(isDrawnAsPlace));
});

describe("hosting files", () => {
  it("load every page of the router directly, with a revalidated shell", () => {
    const urls = pagePaths.flatMap(sampleUrls);
    expect(urls.filter((url) => !servesShell(url))).toEqual([]);
    expect(urls.filter((url) => !noCachePaths.some((pattern) => matchesPagesPattern(pattern, url)))).toEqual([]);
  });

  it("send retired pages to their current homes: a permanent redirect on a full load, the matching redirect in the app", () => {
    expect(retiredRedirects).toEqual(retired);
    for (const [path, to] of retired) {
      expect(servesShell(path), path).toBe(false);
      const element = matchRoutes(routes, path)?.at(-1)?.route.element;
      expect(
        isValidElement(element) && element.type === RetiredRedirect && (element.props as { to: string }).to,
        path,
      ).toBe(to);
    }
  });

  it("serve the shell for nothing that is not a page, so missing assets stay 404s", () => {
    const urls = [...shellRewrites.flatMap(sampleUrls), "/assets/missing.js", "/models/missing.glb", "/missing"];
    expect(urls.filter((url) => servesShell(url) && !isPage(url))).toEqual([]);
  });

  it("serve the Android app's statement list as JSON at its own path, built from the app's manifest", () => {
    const path = `/${ASSET_LINKS_FILE}`;
    expect(headersFor(path)).toContain("Content-Type: application/json");
    expect(redirectSources.filter((pattern) => matchesPagesPattern(pattern, path))).toEqual([]);
    expect(() => assetLinksStatements(readAndroidAppManifest(ANDROID_APP_MANIFEST))).not.toThrow();
  });
});

/** The iOS app's association: the pages it opens (universal links) and the passkeys it shares with the site. */
const APPLE_APP_SITE_ASSOCIATION = "/.well-known/apple-app-site-association";

type AppleAppSiteAssociation = {
  applinks: { details: { appIDs: string[]; components: { "/": string }[] }[] };
  webcredentials: { apps: string[] };
};

const association: AppleAppSiteAssociation = JSON.parse(readHostingFile(APPLE_APP_SITE_ASSOCIATION.slice(1)));

describe("the iOS app's association", () => {
  it("is served as JSON at its own address, never through a redirect or the shell", () => {
    expect(headersFor(APPLE_APP_SITE_ASSOCIATION)).toContain("Content-Type: application/json");
    expect(redirectSources.filter((pattern) => matchesPagesPattern(pattern, APPLE_APP_SITE_ASSOCIATION))).toEqual([]);
  });

  it("opens the app on the router's pages only", () => {
    const linkPaths = association.applinks.details.flatMap((detail) => detail.components.map((path) => path["/"]));
    const pageUrls = pagePaths.flatMap(sampleUrls);
    expect(linkPaths.filter((path) => !pageUrls.some((url) => matchesPagesPattern(path, url)))).toEqual([]);
  });

  // Empty until the owner adds the Apple Team ID (apps/ios/README.md); then each entry is `<Team ID>.<bundle id>`.
  it("names the iOS app by its Team ID and bundle id, the same app for links and passkeys", () => {
    const appIDs = association.applinks.details.flatMap((detail) => detail.appIDs);
    expect(association.webcredentials.apps).toEqual(appIDs);
    for (const appID of appIDs) {
      const [teamId, ...bundleId] = appID.split(".");
      expect(teamId, appID).toMatch(/^[A-Z0-9]{10}$/);
      expect(bundleId.join("."), appID).toBe(iosApp.appId);
    }
  });
});

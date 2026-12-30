import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Platform } from "./platform";
import { keepPreviousClientFiles } from "./previous-client";
import { clientSite, environments } from "./settings";

const REVISION = "b".repeat(40);
const PREVIOUS = "a".repeat(40);
const ADDRESS = "https://previous.pages.test";
const PUBLISHED: Record<string, string> = {
  "/": '<script src="/assets/main-AAAAAAAA.js"></script><link href="/assets/main-CCCCCCCC.css">',
  "/assets/main-AAAAAAAA.js": 'import("./wallet-BBBBBBBB.js"); load("assets/same-DDDDDDDD.js")',
  "/assets/wallet-BBBBBBBB.js": 'import "./main-AAAAAAAA.js"; open("wallet")',
  "/assets/main-CCCCCCCC.css": "body { color: gold }",
  "/model-urls.json": JSON.stringify({ "/models/fox.glb": "/models/fox.111111111111.glb" }),
  "/models/fox.111111111111.glb": "fox",
};
const folders: string[] = [];
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const deployment = (commit: string, status = "success", url = ADDRESS) => ({
  url,
  latest_stage: { status },
  deployment_trigger: { metadata: { commit_hash: commit } },
});

const newBuild = () => {
  const dist = mkdtempSync(join(tmpdir(), "previous-client-"));
  folders.push(dist);
  mkdirSync(join(dist, "assets"));
  writeFileSync(join(dist, "index.html"), "new page");
  writeFileSync(join(dist, "assets/same-DDDDDDDD.js"), "in both versions");
  return dist;
};

const keep = async (dist: string, deployments: ReturnType<typeof deployment>[], published = PUBLISHED) => {
  const log = spyOn(console, "log").mockImplementation(() => {});
  globalThis.fetch = (async (url: URL) => {
    const contents = url.origin === ADDRESS ? published[url.pathname] : undefined;
    return contents === undefined ? new Response(null, { status: 404 }) : new Response(contents);
  }) as unknown as typeof fetch;
  const platform = { accountId: async () => "account", cfList: async () => deployments } as unknown as Platform;
  try {
    await keepPreviousClientFiles(platform, clientSite(environments.dev), dist, REVISION);
    return log.mock.calls.flat();
  } finally {
    log.mockRestore();
  }
};

test("a publish carries every file the page before it can ask for, and changes none of its own", async () => {
  const dist = newBuild();
  const said = await keep(dist, [deployment(PREVIOUS)]);
  expect(readdirSync(join(dist, "assets")).sort()).toEqual([
    "main-AAAAAAAA.js",
    "main-CCCCCCCC.css",
    "same-DDDDDDDD.js",
    "wallet-BBBBBBBB.js",
  ]);
  expect(readFileSync(join(dist, "assets/wallet-BBBBBBBB.js"), "utf8")).toBe(PUBLISHED["/assets/wallet-BBBBBBBB.js"]!);
  expect(readFileSync(join(dist, "assets/same-DDDDDDDD.js"), "utf8")).toBe("in both versions");
  expect(readFileSync(join(dist, "models/fox.111111111111.glb"), "utf8")).toBe("fox");
  expect(readFileSync(join(dist, "index.html"), "utf8")).toBe("new page");
  expect(said).toEqual([`Kept 4 files of commit ${PREVIOUS}.`]);
});

test("a second publish of one commit, or one after a failed publish, still carries the version before it", async () => {
  const dist = newBuild();
  await keep(dist, [
    deployment(REVISION, "success", "https://same-commit.pages.test"),
    deployment("c".repeat(40), "failure", "https://failed.pages.test"),
    deployment(PREVIOUS),
  ]);
  expect(readFileSync(join(dist, "assets/wallet-BBBBBBBB.js"), "utf8")).toBe(PUBLISHED["/assets/wallet-BBBBBBBB.js"]!);
});

test("the first publish of a site carries nothing", async () => {
  const dist = newBuild();
  await keep(dist, [deployment(REVISION)]);
  expect(readdirSync(join(dist, "assets"))).toEqual(["same-DDDDDDDD.js"]);
});

test("a file of the version before that cannot be read stops the publish", async () => {
  const { "/assets/wallet-BBBBBBBB.js": _lost, ...published } = PUBLISHED;
  await expect(keep(newBuild(), [deployment(PREVIOUS)], published)).rejects.toThrow(
    "The previous client's /assets/wallet-BBBBBBBB.js: HTTP 404",
  );
});

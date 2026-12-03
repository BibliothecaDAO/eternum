import { readClientModuleEntries } from "./client-build-files.mjs";
import { readShellRoutes, sampleShellRoute } from "./shell-routes.mjs";
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readUntil } from "./client-playtest/wait.mjs";

const EDGE_RETRY_MS = 15_000;
const EDGE_ATTEMPTS = 5;

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** A game deep link with its query: the one route the shell's patterns do not exercise on their own. */
const GAME_ROUTE = "/g/0x1/1/map?spectate=true";

/** Every page the built app publishes (its _redirects, held to the router), one sample URL each, and a game link. */
const publishedRoutes = async (dist) => [...(await readShellRoutes(dist)).map(sampleShellRoute), GAME_ROUTE];

export async function verifyClientDeployment(dist, origin) {
  const checks = await checkPublishedAssets(dist, origin);
  const modules = checks.length;
  for (const [path, type] of [
    ["/sw.js", /(?:javascript|ecmascript)/i],
    ["/manifest.webmanifest", /application\/(?:manifest\+json|json)/i],
    ["/offline.html", /text\/html/i],
    ["/model-urls.json", /application\/json/i],
  ])
    checks.push(await checkMutableInstallAsset(dist, origin, path, type));
  const modelUrls = JSON.parse(await readFile(join(dist, "model-urls.json"), "utf8"));
  const modelChecks = await verifyPublishedModels(origin, modelUrls);
  checks.push(...modelChecks);
  const entry = await readClientModuleEntries(dist);
  for (const route of await publishedRoutes(dist)) {
    checks.push(await checkPublishedRoute(origin, route, entry));
  }
  checks.push(await checkMissingAsset(origin));
  return { origin, ok: checks.every((check) => check.ok), modules, models: modelChecks.length, checks };
}

async function verifyPublishedModels(origin, modelUrls) {
  const entries = Object.entries(modelUrls);
  if (!entries.length) throw new Error("Build has no published model URLs");
  const checks = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      while (next < entries.length) {
        const [logical, hashed] = entries[next++];
        checks.push(await checkPublishedModel(origin, logical, hashed));
      }
    }),
  );
  return checks;
}

async function checkPublishedModel(origin, logical, path) {
  try {
    const response = await fetch(new URL(path, origin), { method: "HEAD", signal: AbortSignal.timeout(30_000) });
    const type = response.headers.get("content-type") ?? "";
    const cache = response.headers.get("cache-control") ?? "";
    return {
      logical,
      path,
      status: response.status,
      type,
      cache,
      ok: response.status === 200 && !/text\/html/i.test(type) && cache.toLowerCase().includes("immutable"),
    };
  } catch (error) {
    return { logical, path, ok: false, error: error.message };
  }
}

async function checkPublishedAssets(dist, origin) {
  const files = (await readdir(join(dist, "assets"))).filter((name) => /\.(js|css)$/.test(name));
  if (!files.length) throw new Error("Build has no client modules");
  const checks = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < files.length) {
        const file = files[next++];
        checks.push(await checkPublishedAsset(dist, origin, file));
      }
    }),
  );
  return checks;
}

async function fetchResponse(origin, path) {
  return fetch(new URL(path, origin), { signal: AbortSignal.timeout(30_000) });
}

async function checkMutableInstallAsset(dist, origin, path, expectedType) {
  try {
    const response = await fetchResponse(origin, path);
    const type = response.headers.get("content-type") ?? "";
    const cache = response.headers.get("cache-control") ?? "";
    const expected = await readFile(join(dist, path.slice(1)));
    const actual = Buffer.from(await response.arrayBuffer());
    return {
      path,
      status: response.status,
      type,
      cache,
      ok:
        response.status === 200 &&
        expectedType.test(type) &&
        requiresRevalidation(cache) &&
        digest(actual) === digest(expected),
    };
  } catch (error) {
    return { path, ok: false, error: error.message };
  }
}

function requiresRevalidation(cache) {
  const directives = cache
    .toLowerCase()
    .split(",")
    .map((value) => value.trim());
  if (directives.includes("immutable")) return false;
  return directives.includes("no-cache") || directives.includes("no-store") || directives.includes("max-age=0");
}

async function checkPublishedAsset(dist, origin, file) {
  const path = `/assets/${file}`;
  try {
    const response = await fetchResponse(origin, path);
    const type = response.headers.get("content-type") ?? "";
    const expectedType = file.endsWith(".js") ? /(?:javascript|ecmascript)/i : /text\/css/i;
    const expected = await readFile(join(dist, "assets", file));
    const actual = Buffer.from(await response.arrayBuffer());
    return {
      path,
      status: response.status,
      type,
      bytes: actual.length,
      ok: response.status === 200 && expectedType.test(type) && digest(actual) === digest(expected),
    };
  } catch (error) {
    return { path, ok: false, error: error.message };
  }
}

async function checkPublishedRoute(origin, path, entry) {
  try {
    const response = await fetchResponse(origin, path);
    const cache = response.headers.get("cache-control") ?? "";
    const html = await response.text();
    return {
      path,
      status: response.status,
      cache,
      ok: response.status === 200 && entry.every((module) => html.includes(module)) && requiresRevalidation(cache),
    };
  } catch (error) {
    return { path, ok: false, error: error.message };
  }
}

async function checkMissingAsset(origin) {
  const path = `/assets/deployment-check-missing-${Date.now()}.js`;
  try {
    const response = await fetchResponse(origin, path);
    const cache = response.headers.get("cache-control") ?? "";
    await response.arrayBuffer();
    return { path, status: response.status, cache, ok: response.status === 404 && !cache.includes("immutable") };
  } catch (error) {
    return { path, ok: false, error: error.message };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [dist, origin, reportPath = "client-deployment-check.json"] = process.argv.slice(2);
  if (!dist || !origin) throw new Error("Usage: verify-client-deployment.mjs <dist> <origin> [report.json]");
  const attempts = [];
  // Pages can publish the shell before every edge can resolve its new chunks.
  // Keep the failed attempts as evidence; success still requires the full build.
  const attemptOnce = async () => {
    const attempt = attempts.length + 1;
    const result = await verifyClientDeployment(dist, origin);
    attempts.push(result);
    await writeFile(reportPath, JSON.stringify({ ...result, attempts }, null, 2));
    console.log(
      JSON.stringify(
        {
          attempt,
          origin,
          ok: result.ok,
          modules: result.modules,
          models: result.models,
          failures: result.checks.filter((check) => !check.ok),
        },
        null,
        2,
      ),
    );
    return result;
  };
  await readUntil(attemptOnce, (result) => result.ok || attempts.length === EDGE_ATTEMPTS, Infinity, {
    everyMs: EDGE_RETRY_MS,
  });
  if (!attempts.at(-1).ok) process.exitCode = 1;
}

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PublicError } from "./errors";
import type { Platform } from "./platform";
import type { PagesSite } from "./settings";

interface PagesDeployment {
  url: string;
  latest_stage: { status: string };
  deployment_trigger: { metadata: { commit_hash: string } };
}

const READS_AT_ONCE = 16;
const CODE_FILE = /\.(?:js|css)$/;
const NAMED_ASSET = /(?:assets\/|\.\/)([\w.-]+-[\w-]{8}\.\w+)/g;

export async function keepPreviousClientFiles(platform: Platform, site: PagesSite, dist: string, revision: string) {
  const previous = await previousDeployment(platform, site, revision);
  if (!previous) return;
  const kept = [...(await keepAssets(previous.url, dist)), ...(await keepModels(previous.url, dist))];
  console.log(`Kept ${kept.length} files of commit ${previous.deployment_trigger.metadata.commit_hash}.`);
}

async function previousDeployment(platform: Platform, site: PagesSite, revision: string) {
  const newestFirst = await platform.cfList<PagesDeployment>(
    `/accounts/${await platform.accountId()}/pages/projects/${site.pages}/deployments?env=production`,
  );
  return newestFirst.find(
    (deployment) =>
      deployment.latest_stage.status === "success" && deployment.deployment_trigger.metadata.commit_hash !== revision,
  );
}

async function keepAssets(origin: string, dist: string) {
  const kept: string[] = [];
  const found = new Set<string>();
  let next = assetsNamedIn(await (await readPublished(origin, "/")).text());
  while (next.length) {
    next.forEach((path) => found.add(path));
    const named: string[] = [];
    await eachAtOnce(next, async (path) => {
      if (await keepFile(origin, dist, path)) kept.push(path);
      if (CODE_FILE.test(path)) named.push(...assetsNamedIn(await readFile(join(dist, path), "utf8")));
    });
    next = [...new Set(named)].filter((path) => !found.has(path));
  }
  return kept;
}

async function keepModels(origin: string, dist: string) {
  const kept: string[] = [];
  const models = (await (await readPublished(origin, "/model-urls.json")).json()) as Record<string, string>;
  await eachAtOnce(Object.values(models), async (path) => {
    if (await keepFile(origin, dist, path)) kept.push(path);
  });
  return kept;
}

const assetsNamedIn = (text: string) => [
  ...new Set([...text.matchAll(NAMED_ASSET)].map(([, name]) => `/assets/${name}`)),
];

async function keepFile(origin: string, dist: string, path: string) {
  const file = join(dist, path);
  if (existsSync(file)) return false;
  const contents = Buffer.from(await (await readPublished(origin, path)).arrayBuffer());
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, contents);
  return true;
}

async function readPublished(origin: string, path: string) {
  const response = await fetch(new URL(path, origin), {
    redirect: "error",
    headers: { "User-Agent": "realms-deployment/1" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok)
    throw new PublicError(
      `The previous client's ${path}: HTTP ${response.status}`,
      response.status,
      "previous_client_unread",
    );
  return response;
}

async function eachAtOnce(paths: readonly string[], work: (path: string) => Promise<void>) {
  for (let start = 0; start < paths.length; start += READS_AT_ONCE)
    await Promise.all(paths.slice(start, start + READS_AT_ONCE).map(work));
}

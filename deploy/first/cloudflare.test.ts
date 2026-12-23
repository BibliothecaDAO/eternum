import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADMIN_ACCESS } from "./admin-access";
import { requireCloudflareResources, setUpDirectory } from "./cloudflare";
import { PublicError } from "./errors";
import { preparationSteps, type Deployment } from "./main";
import { Platform, bucketsOf, modelCompressionRule, workerName, workers } from "./platform";
import { PrivateStore } from "./private-store";
import { runSteps } from "./run";
import { environments, root, type Inputs, type Target } from "./settings";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});
const account = "private-account-id";
const privateMessage = "private response detail";
function platform(apply = false) {
  return new Platform(environments.dev, { cloudflareToken: "private-token" } as Inputs, {} as PrivateStore, apply);
}
function refused(status: number, code: number) {
  return Response.json(
    { success: false, errors: [{ code, message: privateMessage }, { code: "private-code" }] },
    { status },
  );
}
/** A request's URL without the page a list read asks for, so a fake can match the resource it names. */
function bare(url: unknown) {
  const parsed = new URL(String(url));
  for (const key of ["page", "per_page", "cursor"]) parsed.searchParams.delete(key);
  return parsed.toString();
}
/** What a fake Cloudflare answers a successful read of this path with: the one account, the zone, or an empty list. */
function listed(url: unknown) {
  const path = bare(url);
  if (path.endsWith("/accounts")) return [{ id: account }];
  if (path.includes("/zones?")) return [{ id: "test-zone" }];
  if (path.endsWith("/r2/buckets")) return { buckets: [] };
  return [];
}
function namedError(family: string, status: number, code?: number) {
  return `Cloudflare refused ${family}: ${status}${code === undefined ? "" : ` (${code})`}. Check that the token has this permission and that the product is enabled on the account.`;
}

test.each([
  ["/accounts", "accounts", 403, 10000],
  [`/accounts/${account}/workers/scripts/example`, "Workers scripts", 403, 10000],
  [`/accounts/${account}/d1/database`, "D1", 403, 10000],
  [`/accounts/${account}/r2/buckets`, "R2 buckets", 403, 10042],
  [`/accounts/${account}/pages/projects/missing/domains`, "Pages", 404, 8000007],
  ["/zones?name=private.example", "zone", 403, 10000],
  ["/zones/private-zone/dns_records?name=private.example", "DNS", 403, 10000],
  ["/zones/private-zone/rulesets", "Cache Rules", 403, 10000],
  ["/zones/private-zone/rulesets/phases/http_response_compression/entrypoint", "Response Compression", 403, 10000],
  ["/zones/private-zone/rulesets/private-ruleset/rules/private-rule", "Response Compression", 403, 10000],
] as const)("refusal for %s exposes only family, status and numeric codes", async (path, family, status, code) => {
  globalThis.fetch = (async (_url, _init) => refused(status, code)) as typeof fetch;
  const failure = await platform()
    .cf(path)
    .catch((error) => error);
  expect(failure).toBeInstanceOf(PublicError);
  if (!(failure instanceof PublicError)) throw failure;
  expect(failure.message).toBe(namedError(family, status, code));
  expect(String(failure)).not.toContain(privateMessage);
  expect(String(failure)).not.toContain(account);
  expect(String(failure)).not.toContain("private-token");
  expect(String(failure)).not.toContain("private-code");
});

test("an unstructured refusal still names the family and status without exposing the body", async () => {
  globalThis.fetch = (async (_url, _init) => new Response(privateMessage, { status: 502 })) as typeof fetch;
  await expect(platform().cf(`/accounts/${account}/r2/buckets`)).rejects.toThrow(namedError("R2 buckets", 502));
});

test("a failed Cloudflare envelope at HTTP 200 is also a public refusal", async () => {
  globalThis.fetch = (async (_url, _init) => refused(200, 10000)) as typeof fetch;
  await expect(platform().cf("/accounts")).rejects.toThrow(namedError("accounts", 200, 10000));
});

test("bootstrap PUT shares the sanitized Workers refusal", async () => {
  const methods: string[] = [];
  globalThis.fetch = (async (url, init) => {
    methods.push(init?.method ?? "GET");
    if (init?.method === "PUT") return refused(403, 10000);
    return Response.json({ success: true, result: listed(url) });
  }) as typeof fetch;
  await expect(platform(true).bootstrapWorkers()).rejects.toThrow(namedError("Workers scripts", 403, 10000));
  expect(methods).toEqual(["GET", "GET", "PUT"]);
});

test("a Worker's serving version is its newest deployment, read across a deployment history of many pages", async () => {
  const guardian = workers.find((worker) => worker.id === "guardian")!;
  const script = workerName(guardian, environments.dev);
  // Newest first, as Cloudflare lists them; 25 deployments, ten a page.
  const deployments = Array.from({ length: 25 }, (_, index) => ({
    versions: [{ version_id: `v${25 - index}`, percentage: 100 }],
  }));
  globalThis.fetch = (async (url) => {
    const parsed = new URL(String(url));
    const path = bare(url).split("/client/v4")[1]!;
    if (path === "/accounts") return Response.json({ success: true, result: [{ id: account }] });
    if (path === `/accounts/${account}/workers/scripts`)
      return Response.json({ success: true, result: [{ id: script }] });
    if (path === `/accounts/${account}/workers/scripts/${script}/versions/v25`)
      return Response.json({ success: true, result: { annotations: { "workers/tag": "a".repeat(40) } } });
    if (path !== `/accounts/${account}/workers/scripts/${script}/deployments`) return refused(404, 7003);
    const page = Number(parsed.searchParams.get("page") ?? 1);
    const perPage = Number(parsed.searchParams.get("per_page") ?? 10);
    if (perPage > 10) return refused(400, 8000024);
    return Response.json({
      success: true,
      result: { deployments: deployments.slice((page - 1) * perPage, page * perPage) },
      result_info: { page, per_page: perPage, total_count: 25, total_pages: Math.ceil(25 / perPage) },
    });
  }) as typeof fetch;
  await expect(platform().deployedVersion(guardian)).resolves.toEqual({ id: "v25", revision: "a".repeat(40) });
});

test("prerequisites read each required family once, using GET only", async () => {
  const paths: string[] = [];
  globalThis.fetch = (async (url, init) => {
    expect(init?.method).toBe("GET");
    const path = bare(url).split("/client/v4")[1]!;
    paths.push(path);
    return Response.json({ success: true, result: listed(url) });
  }) as typeof fetch;
  await platform().checkAccess();
  expect(paths.sort()).toEqual(
    [
      "/accounts",
      `/accounts/${account}/d1/database`,
      `/accounts/${account}/pages/projects`,
      `/accounts/${account}/r2/buckets`,
      `/accounts/${account}/workers/scripts`,
      `/zones?name=${environments.dev.zone}`,
      "/zones/test-zone/rulesets",
    ].sort(),
  );
});

test.each([
  ["/r2/buckets", "R2 buckets", 10042],
  ["/rulesets", "Cache Rules", 10000],
] as const)(
  "%s refusal stops Deployment prerequisites before any funded step or write",
  async (suffix, family, code) => {
    globalThis.fetch = (async (url, init) => {
      expect(init?.method).toBe("GET");
      if (bare(url).endsWith(suffix)) return refused(403, code);
      return Response.json({ success: true, result: listed(url) });
    }) as typeof fetch;
    const steps = preparationSteps({ target: environments.dev, platform: platform(true) } as Deployment);
    const index = steps.findIndex((step) => step.name === "Deployment prerequisites");
    expect(index).toBeLessThan(steps.findIndex((step) => step.name === "Fund and deploy accounts"));
    let laterReads = 0;
    let writes = 0;
    await expect(
      runSteps(
        [
          steps[index]!,
          {
            name: "Funded step",
            payer: "deployer",
            cost: "STRK",
            inspect: async () => {
              laterReads++;
              return { done: false, detail: "" };
            },
            apply: async () => {
              writes++;
            },
          },
        ],
        true,
        () => {},
      ),
    ).rejects.toThrow(namedError(family, 403, code));
    expect(laterReads).toBe(0);
    expect(writes).toBe(0);
  },
);

test("dry-run output keeps the sanitized refusal instead of hiding its cause", async () => {
  globalThis.fetch = (async (_url, _init) => refused(403, 10042)) as typeof fetch;
  const lines: string[] = [];
  const run = runSteps(
    [
      {
        name: "Cloudflare resources",
        payer: "none",
        cost: "0 STRK",
        inspect: async () => {
          await platform().cf(`/accounts/${account}/r2/buckets`);
          return { done: true, detail: "" };
        },
        apply: async () => {
          throw new Error("No writes expected");
        },
      },
    ],
    false,
    (line) => lines.push(line),
  );
  await expect(run).rejects.toThrow(namedError("R2 buckets", 403, 10042));
  expect(lines[1]).toContain(namedError("R2 buckets", 403, 10042));
  expect(lines.join("\n")).not.toContain(privateMessage);
});

test("a zone not visible to the token refuses the cache rules probe", async () => {
  const paths: string[] = [];
  globalThis.fetch = (async (url, _init) => {
    paths.push(bare(url));
    return Response.json({ success: true, result: bare(url).includes("/zones?") ? [] : listed(url) });
  }) as typeof fetch;
  await expect(platform().checkAccess()).rejects.toThrow("Cloudflare zone unavailable; check Zone read permission");
  expect(paths.some((path) => path.endsWith("/rulesets"))).toBe(false);
});

/**
 * A Cloudflare account whose every list is long: each answers at most 5 per page, by page number, or by cursor for R2,
 * with the deploy's own resources last. Records every request.
 */
function crowdedAccount() {
  const requests: string[] = [];
  const others = (prefix: string) =>
    Array.from({ length: 12 }, (_, i) => ({ id: `${prefix}-${i}`, name: `${prefix}-${i}` }));
  const target = environments.dev;
  const lists: Record<string, unknown[]> = {
    "/accounts": [{ id: account }],
    [`/accounts/${account}/d1/database`]: [
      ...others("db"),
      ...["realms-identity", "realms-launch", "realms-admin"].map((name) => ({ name: `${name}-${target.worker}` })),
    ],
    [`/accounts/${account}/pages/projects`]: [
      ...others("project"),
      { name: target.pages },
      { name: target.docs.pages },
    ],
    [`/accounts/${account}/pages/projects/${target.pages}/domains`]: [
      ...others("domain"),
      { name: new URL(target.origin).hostname },
    ],
    [`/accounts/${account}/pages/projects/${target.docs.pages}/domains`]: [
      ...others("domain"),
      { name: new URL(target.docs.origin).hostname },
    ],
    [`/zones?name=${target.zone}`]: [{ id: "test-zone" }],
    [`/zones/test-zone/dns_records?name=${new URL(target.origin).hostname}`]: [
      { type: "CNAME", content: `${target.pages}.pages.dev` },
    ],
    [`/zones/test-zone/dns_records?name=${new URL(target.docs.origin).hostname}`]: [
      { type: "CNAME", content: `${target.docs.pages}.pages.dev` },
    ],
    [`/accounts/${account}/workers/scripts`]: [],
    ["/zones/test-zone/rulesets"]: [{ id: "compression", kind: "zone", phase: "http_response_compression" }],
  };
  const buckets = [...others("bucket"), ...bucketsOf(target).map((name) => ({ name }))];
  globalThis.fetch = (async (url, init) => {
    const method = init?.method ?? "GET";
    const parsed = new URL(String(url));
    requests.push(`${method} ${bare(url).split("/client/v4")[1]}`);
    if (method !== "GET") return Response.json({ success: true, result: {} });
    const path = bare(url).split("/client/v4")[1]!;
    const asked = Number(parsed.searchParams.get("per_page") ?? 5);
    // As Cloudflare's Pages lists do: a page size over 10 is refused, not shortened.
    if (asked > 10) return refused(400, 8000024);
    const perPage = Math.min(asked, 5);
    if (path === `/accounts/${account}/r2/buckets`) {
      const start = Number(parsed.searchParams.get("cursor") ?? 0);
      const end = start + perPage;
      return Response.json({
        success: true,
        result: { buckets: buckets.slice(start, end) },
        result_info: { per_page: perPage, ...(end < buckets.length ? { cursor: String(end) } : {}) },
      });
    }
    const project = /\/pages\/projects\/([^/]+)$/.exec(path)?.[1];
    if (project) return Response.json({ success: true, result: { name: project, subdomain: `${project}.pages.dev` } });
    if (path.endsWith("/entrypoint"))
      return Response.json({ success: true, result: { rules: [{ id: "ours", ...modelCompressionRule(target) }] } });
    const items = lists[path];
    if (!items) return refused(404, 7003);
    const page = Number(parsed.searchParams.get("page") ?? 1);
    const result = items.slice((page - 1) * perPage, page * perPage);
    return Response.json({
      success: true,
      result,
      result_info: {
        page,
        per_page: perPage,
        count: result.length,
        total_count: items.length,
        total_pages: Math.ceil(items.length / perPage) || 1,
      },
    });
  }) as typeof fetch;
  return requests;
}

test("a list Cloudflare answers in part is refused as a single read, and read whole as a list", async () => {
  crowdedAccount();
  const value = platform();
  await expect(value.cf(`/accounts/${account}/d1/database`)).rejects.toThrow("Cloudflare listed only part of D1");
  expect((await value.cfList<{ name: string }>(`/accounts/${account}/d1/database`)).map(({ name }) => name)).toEqual([
    ...Array.from({ length: 12 }, (_, i) => `db-${i}`),
    "realms-identity-staging",
    "realms-launch-staging",
    "realms-admin-staging",
  ]);
});

test("setup finds its databases, both sites' projects, domains and DNS, and its bucket on later pages, and creates nothing", async () => {
  const requests = crowdedAccount();
  const value = platform(true);
  expect(await value.resourcesPresent()).toBe(true);
  await value.prepareResources();
  expect(requests.filter((request) => !request.startsWith("GET"))).toEqual([]);
  expect(requests.filter((request) => request.endsWith("/r2/buckets")).length).toBeGreaterThan(2);
});

/** An account holding none of an environment's resources; Cloudflare gives the new docs project a suffixed host. */
function emptyAccount(dns: Record<string, { type: string; content: string }[]> = {}) {
  const writes: { method: string; path: string; body: unknown }[] = [];
  const target = environments.production;
  const created = new Set<string>();
  globalThis.fetch = (async (url, init) => {
    const method = init?.method ?? "GET";
    const path = bare(url).split("/client/v4")[1]!;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (method !== "GET") {
      writes.push({ method, path, body });
      if (path.endsWith("/pages/projects")) created.add(body.name);
      return Response.json({ success: true, result: {} });
    }
    const project = /\/pages\/projects\/([^/]+)$/.exec(path)?.[1];
    if (project && created.has(project)) {
      const subdomain = project === target.docs.pages ? `${project}-7xq.pages.dev` : `${project}.pages.dev`;
      return Response.json({ success: true, result: { name: project, subdomain } });
    }
    const dnsName = /dns_records\?name=(.+)$/.exec(path)?.[1];
    const result = path.endsWith("/accounts")
      ? [{ id: account }]
      : path.includes("/zones?")
        ? [{ id: "test-zone" }]
        : path.endsWith("/r2/buckets")
          ? { buckets: [] }
          : dnsName
            ? (dns[dnsName] ?? [])
            : [];
    return Response.json({ success: true, result, result_info: { page: 1, total_pages: 1 } });
  }) as typeof fetch;
  return { writes, target };
}

test("setup creates each site's project, hostname and a record to the project's own pages.dev host", async () => {
  const { writes, target } = emptyAccount();
  const value = new Platform(target, { cloudflareToken: "private-token" } as Inputs, {} as PrivateStore, true);
  expect(await value.resourcesPresent()).toBe(false);
  await value.prepareResources();
  const site = (pages: string, hostname: string, host: string) => [
    { method: "POST", path: `/accounts/${account}/pages/projects`, body: { name: pages, production_branch: "main" } },
    { method: "POST", path: `/accounts/${account}/pages/projects/${pages}/domains`, body: { name: hostname } },
    {
      method: "POST",
      path: "/zones/test-zone/dns_records",
      body: { type: "CNAME", name: hostname, content: host, proxied: true },
    },
  ];
  expect(writes.filter((write) => write.path.includes("/pages/") || write.path.includes("/dns_records"))).toEqual([
    ...site("eternum-game", "play.realms.party", "eternum-game.pages.dev"),
    ...site("realms-docs", "docs.realms.party", "realms-docs-7xq.pages.dev"),
  ]); // The status monitor's bucket and the identity Worker's shared cards, each as its Worker binds it.
  expect(writes.filter((write) => write.path.endsWith("/r2/buckets")).map((write) => write.body)).toEqual([
    { name: "realms-status" },
    { name: "realms-share-cards" },
  ]);
});

type ZoneRule = ReturnType<typeof modelCompressionRule>;

function compressionZone(rules: ZoneRule[] | null) {
  let entrypoint = rules && { id: "compression", rules: [...rules] };
  const writes: { method: string; path: string; body: unknown }[] = [];
  globalThis.fetch = (async (url, init) => {
    const method = init?.method ?? "GET";
    const path = bare(url).split("/client/v4")[1]!;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const answer = (result: unknown) => Response.json({ success: true, result });
    if (!path.startsWith("/zones/test-zone/rulesets")) return answer(method === "GET" ? listed(url) : {});
    if (method !== "GET") writes.push({ method, path, body });
    if (path === "/zones/test-zone/rulesets")
      return answer(entrypoint ? [{ id: entrypoint.id, kind: "zone", phase: "http_response_compression" }] : []);
    if (method === "PUT") entrypoint = { id: "compression", rules: [{ id: "created", ...body.rules[0] }] };
    if (method === "POST") entrypoint!.rules.push({ id: "added", ...body });
    const rule = /\/rules\/([^/]+)$/.exec(path)?.[1];
    if (method === "PATCH")
      entrypoint!.rules = entrypoint!.rules.map((each) => (each.id === rule ? { id: rule, ...body } : each));
    return answer(entrypoint);
  }) as typeof fetch;
  return { writes: () => writes, rules: () => entrypoint?.rules };
}

const theirs: ZoneRule = {
  id: "theirs",
  description: "Another team's rule",
  expression: "true",
  action: "compress_response",
};

test("the models' rule compresses the client's own models, brotli first, then gzip", () => {
  expect(modelCompressionRule(environments.dev)).toEqual({
    description: "Realms client models, brotli or gzip",
    expression: '(http.host eq "play.dev-realms.party" and starts_with(http.request.uri.path, "/models/"))',
    action: "compress_response",
    action_parameters: { algorithms: [{ name: "brotli" }, { name: "gzip" }] },
    enabled: true,
  });
});

test("setup gives a zone with no compression rules the models' rule, and a second run writes nothing", async () => {
  const zone = compressionZone(null);
  await platform(true).prepareResources();
  await platform(true).prepareResources();
  expect(zone.writes()).toEqual([
    {
      method: "PUT",
      path: "/zones/test-zone/rulesets/phases/http_response_compression/entrypoint",
      body: { rules: [modelCompressionRule(environments.dev)] },
    },
  ]);
  expect(zone.rules()).toEqual([{ id: "created", ...modelCompressionRule(environments.dev) }]);
});

test("setup adds the models' rule beside the zone's other compression rules, once", async () => {
  const zone = compressionZone([theirs]);
  await platform(true).prepareResources();
  await platform(true).prepareResources();
  expect(zone.writes()).toEqual([
    {
      method: "POST",
      path: "/zones/test-zone/rulesets/compression/rules",
      body: modelCompressionRule(environments.dev),
    },
  ]);
  expect(zone.rules()).toEqual([theirs, { id: "added", ...modelCompressionRule(environments.dev) }]);
});

test("setup brings its own rule, found by its description, up to date and leaves the others as they are", async () => {
  const stale = { ...modelCompressionRule(environments.dev), id: "ours", expression: '(http.host eq "old.example")' };
  const zone = compressionZone([theirs, stale]);
  await platform(true).prepareResources();
  await platform(true).prepareResources();
  expect(zone.writes()).toEqual([
    {
      method: "PATCH",
      path: "/zones/test-zone/rulesets/compression/rules/ours",
      body: modelCompressionRule(environments.dev),
    },
  ]);
  expect(zone.rules()).toEqual([theirs, { id: "ours", ...modelCompressionRule(environments.dev) }]);
});

test("publishing refuses an environment whose docs site setup has not created yet", async () => {
  const { target } = emptyAccount();
  const value = new Platform(target, { cloudflareToken: "private-token" } as Inputs, {} as PrivateStore, true);
  await expect(requireCloudflareResources(value)).rejects.toThrow(
    "run setup with --apply before publishing Cloudflare",
  );
  crowdedAccount();
  await requireCloudflareResources(platform(true));
});

test("setup never overwrites a docs hostname the zone already points elsewhere", async () => {
  const { target } = emptyAccount({ "docs.realms.party": [{ type: "CNAME", content: "cname.vercel-dns.com" }] });
  const value = new Platform(target, { cloudflareToken: "private-token" } as Inputs, {} as PrivateStore, true);
  await expect(value.prepareResources()).rejects.toThrow("Existing DNS for docs.realms.party differs");
});

const temporary: string[] = [];
afterEach(() => {
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const privateDirectory = () => {
  const directory = join(mkdtempSync(join(tmpdir(), "cloudflare-test-")), "private");
  temporary.push(directory);
  return { directory, store: new PrivateStore(directory, root, true) };
};
const inputs: Inputs = {
  cloudflareToken: "fake-cloudflare",
  rpc: "https://starknet-mainnet.g.alchemy.com/v2/throwaway",
  evmRpcUrl: "https://eth-mainnet.g.alchemy.com/v2/evm-throwaway",
  resend: "fake-resend",
  discordClientId: "fake-discord-id",
  cosignerPublicKey: "0x123",
  cosignerUrl: "https://cosigner.test",
  cosignerToken: "test-cosigner-token",
  discordClientSecret: "fake-discord-secret",
  frontierStart: "2027-01-01T00:00:00Z",
  frontierEnd: "2027-01-21T00:00:00Z",
};

test("publishing refuses a directory set up before the admin had Access, before anything deploys", () => {
  const { directory, store } = privateDirectory();
  expect(() => setUpDirectory(directory)).toThrow("Run setup before publishing Cloudflare");
  store.write("inputs.json", inputs);
  expect(() => setUpDirectory(directory)).toThrow("Admin access is not set up yet");
  store.write(ADMIN_ACCESS, { teamDomain: "realms.cloudflareaccess.com", audience: "aud", operators: [], writers: [] });
  expect(setUpDirectory(directory).inputs).toEqual(inputs);
});

test("each environment's Worker and bucket names are the ones its wrangler configs declare", () => {
  const names = (target: Target) =>
    Object.fromEntries(workers.map((worker) => [worker.id, workerName(worker, target)]));
  expect(names(environments.dev)).toEqual({
    guardian: "realms-guardian-staging",
    identity: "realms-identity-staging",
    relay: "realms-value-relay-staging",
    monitor: "realms-value-monitor-staging",
    launch: "realms-launch-staging",
    status: "realms-status-monitor-staging",
    admin: "realms-admin-staging",
  });
  expect(names(environments.production)).toEqual({
    guardian: "realms-guardian",
    identity: "realms-identity",
    relay: "realms-value-relay",
    monitor: "realms-value-monitor",
    launch: "realms-launch",
    status: "realms-status-monitor",
    admin: "realms-admin",
  });
  expect(bucketsOf(environments.dev)).toEqual(["realms-status-staging", "realms-share-cards-staging"]);
  expect(bucketsOf(environments.production)).toEqual(["realms-status", "realms-share-cards"]);
  expect(() => workerName(workers[0], { ...environments.dev, worker: "absent" })).toThrow("has no absent environment");
});

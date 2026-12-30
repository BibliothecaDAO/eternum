import { afterEach, expect, it, vi } from "vitest";
import { realmMapPath } from "./realm-map-path";
import { realmMap } from "./realm-maps";

const env = { ENVIRONMENT: "staging", MARKETPLACE_API_URL: "https://market.test/api/marketplace" } as const;
const file = `${"a9".repeat(32)}.svg`;
const path = `/api/realm-maps/${file}`;
const remote = `${env.MARKETPLACE_API_URL}/v1/chains/SN_MAIN/assets/${file}`;
const request = (name = file, method = "GET") =>
  new Request(`https://play.test/api/realm-maps/${name}`, {
    method,
    headers: { Cookie: "private=1", Origin: "https://play.test" },
  });
const cacheOf = () => {
  const match = vi.fn().mockResolvedValue(undefined);
  const put = vi.fn(async (_key: Request, response: Response) => {
    match.mockResolvedValue(response);
  });
  return { match, put };
};
const picture = (body: string) =>
  new Response(body, {
    headers: { "content-type": "image/svg+xml; charset=utf-8", "set-cookie": "other=1" },
  });

afterEach(() => vi.unstubAllGlobals());

it("accepts only map names in the configured collection asset directory", () => {
  expect(realmMapPath(env, remote)).toBe(path);
  expect(realmMapPath(env, new URL(remote).pathname)).toBe(path);
  expect(realmMapPath(env, remote.replace("market.test", "other.test"))).toBeNull();
  expect(realmMapPath(env, remote.replace("SN_MAIN", "SN_OTHER"))).toBeNull();
  expect(realmMapPath(env, null)).toBeNull();
});

it("serves a sandboxed picture from the index without sending player headers and reuses the saved copy", async () => {
  const source = vi.fn().mockResolvedValue(picture("<svg/>"));
  vi.stubGlobal("fetch", source);
  const cache = cacheOf();
  const response = await realmMap(request(), env, cache);
  expect(source).toHaveBeenCalledWith(new URL(remote), { redirect: "manual", signal: expect.any(AbortSignal) });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/svg+xml");
  expect(response.headers.get("content-security-policy")).toBe(
    "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
  );
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(response.headers.has("set-cookie")).toBe(false);
  expect(await response.text()).toBe("<svg/>");
  expect(await (await realmMap(request(), env, cache)).text()).toBe("<svg/>");
  expect(source).toHaveBeenCalledTimes(1);
});

it.each(["other.svg", "../" + file, "A" + file.slice(1), file + ".html", file + "?query", "%2f" + file, ""])(
  "refuses an invalid picture %s before fetching",
  async (name) => {
    const source = vi.fn();
    vi.stubGlobal("fetch", source);
    expect((await realmMap(request(name), env, cacheOf())).status).toBe(404);
    expect((await realmMap(request(file, "POST"), env, cacheOf())).status).toBe(404);
    expect(source).not.toHaveBeenCalled();
  },
);

it.each([
  ["redirect", () => Response.redirect("https://elsewhere.test/")],
  ["missing", () => new Response(null, { status: 404 })],
  ["wrong type", () => new Response("<html/>", { headers: { "content-type": "text/html" } })],
  ["oversized", () => picture("x".repeat(2_000_001))],
  [
    "timeout",
    () => {
      throw new Error("timeout");
    },
  ],
] as const)("never caches a %s response", async (_reason, answer) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => answer()),
  );
  const cache = cacheOf();
  const failure = await realmMap(request(), env, cache);
  expect(failure.status).toBe(502);
  expect(failure.headers.get("cache-control")).toBe("no-store");
  expect(cache.put).not.toHaveBeenCalled();
});

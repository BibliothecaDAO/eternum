import { afterEach, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LAYERSWAP_SOURCES } from "../../packages/chain/src/layerswap";
import { main } from "./layerswap-routes";

const KEY = "ls_test_route_key";
const temporary: string[] = [];
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

const privateDirectory = () => {
  const base = mkdtempSync(join(tmpdir(), "layerswap-routes-"));
  temporary.push(base);
  const directory = join(base, "private");
  mkdirSync(directory, { mode: 0o700 });
  writeFileSync(join(directory, "layerswap-api-key"), `${KEY}\n`, { mode: 0o600 });
  chmodSync(directory, 0o700);
  return directory;
};

const routeName = (network: string | null, token: string | null) => `${network} ${token}`;
const listedNetworks = [...new Set(LAYERSWAP_SOURCES.map((source) => source.network))].map((name) => ({
  name,
  node_url: "https://node.test",
  tokens: LAYERSWAP_SOURCES.filter((source) => source.network === name).map((source) => ({
    symbol: source.token,
    contract: null,
    decimals: 6,
    price_in_usd: 1,
    precision: 2,
    supports_gasless_deposit: true,
  })),
}));

const layerswap = (refused: string) => {
  const asked: { url: string; key: string | null }[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    asked.push({ url: url.href, key: new Headers(init?.headers).get("X-LS-APIKEY") });
    if (url.pathname.endsWith("/networks")) return Response.json({ data: listedNetworks, error: null });
    if (routeName(url.searchParams.get("source_network"), url.searchParams.get("source_token")) === refused)
      return Response.json({ data: null, error: { code: "ROUTE_NOT_FOUND_ERROR" } }, { status: 404 });
    return Response.json({ data: { quote: {} }, error: null });
  }) as typeof fetch;
  return { asked, fetchImpl };
};

test("quotes a $1 deposit from every Layerswap source to the receiver's Starknet USDC with the saved key, prints each route, and fails naming the ones Layerswap refuses, never printing the key", async () => {
  const last = LAYERSWAP_SOURCES.at(-1)!;
  const refused = routeName(last.network, last.token);
  const { asked, fetchImpl } = layerswap(refused);
  const lines: string[] = [];
  await expect(main([privateDirectory()], (line) => lines.push(line), fetchImpl)).rejects.toThrow(
    "Layerswap routes no $1 deposit",
  );
  expect(lines).toEqual(
    LAYERSWAP_SOURCES.map((source) => {
      const name = routeName(source.network, source.token);
      return `${name}: ${name === refused ? "ROUTE_NOT_FOUND_ERROR" : "routed"}`;
    }),
  );
  const quotes = asked.filter(({ url }) => url.includes("/quote?"));
  expect(quotes).toHaveLength(LAYERSWAP_SOURCES.length);
  for (const { url, key } of quotes) {
    const query = new URL(url).searchParams;
    expect(key).toBe(KEY);
    expect([query.get("destination_network"), query.get("destination_token"), query.get("amount")]).toEqual([
      "STARKNET_MAINNET",
      "USDC",
      "1",
    ]);
  }
  expect(lines.join("\n")).not.toContain(KEY);
});

test("passes when Layerswap routes every source", async () => {
  const { fetchImpl } = layerswap("no route refused");
  const lines: string[] = [];
  await main([privateDirectory()], (line) => lines.push(line), fetchImpl);
  expect(lines).toEqual(LAYERSWAP_SOURCES.map((source) => `${routeName(source.network, source.token)}: routed`));
});

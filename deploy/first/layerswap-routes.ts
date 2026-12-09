#!/usr/bin/env bun
import { checkLayerswapRoutes } from "../../apps/realms/server/layerswap";
import { PublicError, reportFailure } from "./errors";
import { PrivateStore } from "./private-store";
import { root } from "./settings";

const USAGE = "Usage: pnpm run layerswap-routes /absolute/private-directory";

export async function main(
  args = process.argv.slice(2),
  output: (line: string) => void = console.log,
  fetchImpl: typeof fetch = fetch,
) {
  const [directory, ...extra] = args;
  if (!directory || extra.length) throw new PublicError(USAGE);
  const apiKey = new PrivateStore(directory, root, false).readText("layerswap-api-key")?.trim();
  if (!apiKey) throw new PublicError("Save the Layerswap API key as layerswap-api-key in the private directory first");
  const routes = await checkLayerswapRoutes({ apiKey }, fetchImpl);
  for (const route of routes) output(`${route.network} ${route.token}: ${route.refusal ?? "routed"}`);
  if (routes.some((route) => route.refusal !== null))
    throw new PublicError("Layerswap routes no $1 deposit from each source marked with its refusal above");
}

if (import.meta.main) main().catch(reportFailure);

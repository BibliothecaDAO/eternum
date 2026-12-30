import { setTimeout } from "node:timers/promises";
import { LibraryError, RpcProvider } from "starknet";

const WAITS_BEFORE_ANOTHER_TRY_MS = [1_000, 2_000, 4_000];

export class ProviderBusy extends LibraryError {}

export function mainnetReader(
  rpcUrl: string,
  { send = (url, init) => fetch(url, init), wait = setTimeout }: { send?: Send; wait?: (ms: number) => unknown } = {},
): RpcProvider {
  let turn: Promise<unknown> = Promise.resolve();
  return new RpcProvider({
    nodeUrl: rpcUrl,
    blockIdentifier: "latest",
    baseFetch: (url, init) => {
      const answer = turn.then(() => answered(() => send(url, init), wait));
      turn = answer.catch(() => undefined);
      return answer;
    },
  });
}

type Send = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;

async function answered(ask: () => Promise<Response>, wait: (ms: number) => unknown): Promise<Response> {
  for (const pause of WAITS_BEFORE_ANOTHER_TRY_MS) {
    const response = await ask();
    if (response.status !== 429) return response;
    await wait(pause);
  }
  const response = await ask();
  if (response.status !== 429) return response;
  const tries = WAITS_BEFORE_ANOTHER_TRY_MS.length + 1;
  throw new ProviderBusy(`the mainnet provider refused the read ${tries} times: too many requests (429)`);
}

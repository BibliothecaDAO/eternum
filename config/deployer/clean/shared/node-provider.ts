import { RpcProvider } from "starknet";

const NODE_BUSY = -32009;
export const BUSY_RETRY_MS = 20;
const BUSY_ATTEMPTS = 500;

export const isNodeBusy = (reply: unknown) =>
  !!reply && typeof reply === "object" && (reply as { error?: { code?: unknown } }).error?.code === NODE_BUSY;

const isBusy = (body: string) => {
  try {
    return isNodeBusy(JSON.parse(body));
  } catch {
    return false;
  }
};

async function sendUntilServed(...[input, init]: Parameters<typeof fetch>): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(input, init);
    const body = await response.text();
    if (!isBusy(body) || attempt === BUSY_ATTEMPTS) return new Response(body, response);
    await Bun.sleep(BUSY_RETRY_MS);
  }
}

export function nodeProvider(nodeUrl: string): RpcProvider {
  return new RpcProvider({ nodeUrl, baseFetch: sendUntilServed as typeof fetch });
}

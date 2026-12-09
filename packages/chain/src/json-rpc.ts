export class JsonRpcRefusal extends Error {
  constructor(
    readonly method: string,
    readonly code: number | undefined,
  ) {
    super(`rpc_error_${method}_${code ?? "unknown"}`);
  }
}

export const jsonRpcCall = async <T>(
  url: string,
  method: string,
  params: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<T> => {
  const response = await fetchImpl(url, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (response.status >= 300 && response.status < 400)
    throw new Error("rpc_redirect_refused");
  if (!response.ok) throw new Error(`rpc_http_${response.status}`);
  const answer = (await response.json()) as {
    result?: T;
    error?: { code?: number };
  };
  if (answer.error !== undefined || answer.result === undefined)
    throw new JsonRpcRefusal(method, answer.error?.code);
  return answer.result;
};

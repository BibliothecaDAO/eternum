export class JsonRpcRefusal extends Error {
  constructor(
    readonly method: string,
    readonly code: number | undefined,
  ) {
    super(`rpc_error_${method}_${code ?? "unknown"}`);
  }
}

export interface JsonRpcRequest {
  readonly method: string;
  readonly params: unknown;
}

interface JsonRpcAnswer {
  id?: number;
  result?: unknown;
  error?: { code?: number };
}

export const jsonRpcCall = async <T>(
  url: string,
  method: string,
  params: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<T> => {
  const answer = await postJsonRpc<JsonRpcAnswer>(
    url,
    { jsonrpc: "2.0", id: 1, method, params },
    fetchImpl,
  );
  return resultOf(method, answer) as T;
};

export const jsonRpcBatch = async (
  url: string,
  requests: readonly JsonRpcRequest[],
  fetchImpl: typeof fetch = fetch,
): Promise<(() => unknown)[]> => {
  const answers = await postJsonRpc<readonly JsonRpcAnswer[]>(
    url,
    requests.map((request, id) => ({ jsonrpc: "2.0", id, ...request })),
    fetchImpl,
  );
  if (!Array.isArray(answers)) throw new Error("rpc_batch_refused");
  return requests.map(
    ({ method }, id) =>
      () =>
        resultOf(
          method,
          answers.find((answer) => answer.id === id),
        ),
  );
};

const postJsonRpc = async <T>(
  url: string,
  body: unknown,
  fetchImpl: typeof fetch,
): Promise<T> => {
  const response = await fetchImpl(url, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status >= 300 && response.status < 400)
    throw new Error("rpc_redirect_refused");
  if (!response.ok) throw new Error(`rpc_http_${response.status}`);
  return (await response.json()) as T;
};

const resultOf = (method: string, answer: JsonRpcAnswer | undefined) => {
  if (answer?.error !== undefined || answer?.result === undefined)
    throw new JsonRpcRefusal(method, answer?.error?.code);
  return answer.result;
};

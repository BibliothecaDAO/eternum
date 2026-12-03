export const readHerald = async <T>(
  shardUrl: string,
  path: string,
  fetchShard: typeof fetch,
  timeoutMs = 5_000,
): Promise<T> => {
  const response = await fetchShard(`${shardUrl}${path}`, {
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "manual",
  });
  if (!response.ok) throw new Error(`${shardUrl}${path} answered ${response.status}`);
  return (await response.json()) as T;
};

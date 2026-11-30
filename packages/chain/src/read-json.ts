const READ_DEADLINE_MS = 10_000;

export const readJsonWithin = async (
  service: string,
  get: typeof fetch,
  url: string,
  init?: RequestInit,
): Promise<unknown> => {
  const path = new URL(url).pathname;
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(
        new Error(`${service} ${path}: no answer in ${READ_DEADLINE_MS} ms`),
      );
    }, READ_DEADLINE_MS);
  });
  const read = async () => {
    const response = await get(url, {
      ...init,
      redirect: "manual",
      signal: abort.signal,
    });
    if (!response.ok) throw new Error(`${service} ${path}: ${response.status}`);
    return response.json();
  };
  try {
    return await Promise.race([read(), deadline]);
  } finally {
    clearTimeout(timer);
  }
};

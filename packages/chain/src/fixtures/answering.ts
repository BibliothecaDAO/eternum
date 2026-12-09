export const answering = (body: unknown, status = 200) => {
  const asked: { url: string; init?: RequestInit }[] = [];
  const get = (async (url: string, init?: RequestInit) => {
    asked.push({ url: String(url), init });
    return Response.json(body, { status });
  }) as typeof fetch;
  return { get, asked };
};

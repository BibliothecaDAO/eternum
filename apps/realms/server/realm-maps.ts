import { json, readBody } from "./http";
import { MAP_FILE, mapDirectory, type MapSource, REALM_MAPS } from "./realm-map-path";

const MAX_MAP_BYTES = 2_000_000;
const SVG = "image/svg+xml";

const readMap = async (url: URL): Promise<Response> => {
  const answer = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(3_000) });
  if (answer.status !== 200 || answer.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== SVG) {
    await answer.body?.cancel();
    return json({ error: "map_unavailable" }, 502);
  }
  const svg = await readBody(answer, MAX_MAP_BYTES);
  return new Response(svg, {
    headers: {
      "content-type": SVG,
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
};

export async function realmMap(
  request: Request,
  env: MapSource,
  cache: Pick<Cache, "match" | "put">,
): Promise<Response> {
  const url = new URL(request.url);
  const name = url.pathname.slice(REALM_MAPS.length);
  if (!url.pathname.startsWith(REALM_MAPS) || request.method !== "GET" || url.search || !MAP_FILE.test(name))
    return json({ error: "not_found" }, 404);
  const key = new Request(url);
  const cached = await cache.match(key);
  if (cached) return cached;
  const picture = await readMap(new URL(name, mapDirectory(env))).catch(() => json({ error: "map_unavailable" }, 502));
  if (picture.ok) await cache.put(key, picture.clone());
  return picture;
}

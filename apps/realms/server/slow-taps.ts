import { SLOW_TAP_BYTES, SlowTap } from "@realms-world/identity";
import { Schema } from "effect";

import { json, readBody } from "./http";

const decodeSlowTap = Schema.decodeUnknownSync(SlowTap);

const readSlowTap = async (request: Request): Promise<SlowTap | null> => {
  try {
    return decodeSlowTap(JSON.parse(await readBody(request, SLOW_TAP_BYTES)));
  } catch {
    return null;
  }
};

export const handleSlowTap = async (request: Request): Promise<Response> => {
  const tap = await readSlowTap(request);
  if (!tap) return json({ error: "invalid_slow_tap" }, 400);
  console.info(JSON.stringify({ event: "slow_tap", ...tap }));
  return new Response(null, { status: 204 });
};

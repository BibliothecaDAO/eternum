import {
  PlayerRequestError,
  playerRead,
  playerRequest,
  type PlayerIdentity,
} from "@realms-world/value-ledger/player-request";
import { Hono } from "hono";
import { operatorOnly } from "./auth";
import type { BlitzQueue } from "./blitz-queue";

export function createBlitzRoutes(queue: BlitzQueue, identity: PlayerIdentity, operatorToken: string) {
  const app = new Hono();
  app.onError((error) => {
    if (error instanceof PlayerRequestError) return Response.json({ error: error.code }, { status: error.status });
    throw error;
  });
  app.get("/queue", (context) =>
    playerRead(context.req.raw, identity, ({ account }) => queue.answer(account, Date.now())),
  );
  app.post("/queue", (context) =>
    playerRequest(context.req.raw, identity, ({ account }) => queue.join(account, Date.now())),
  );
  app.delete("/queue", (context) =>
    playerRequest(context.req.raw, identity, ({ account }) => queue.leave(account, Date.now())),
  );

  app.use("/window", operatorOnly(operatorToken));
  app.use("/test-accounts", operatorOnly(operatorToken));
  app.post("/window", async (context) => {
    const body = (await context.req.json().catch(() => null)) as { closesAt?: unknown } | null;
    const closesAt = typeof body?.closesAt === "string" ? Date.parse(body.closesAt) : Number.NaN;
    if (!Number.isSafeInteger(closesAt) || closesAt <= Date.now())
      return context.json({ error: "invalid_window" }, 400);
    await queue.openWindow(closesAt, Date.now());
    return context.json({ open: true, closesAt: new Date(closesAt).toISOString() });
  });
  app.delete("/window", async (context) => {
    await queue.closeWindow(Date.now());
    return context.json({ open: false });
  });
  app.post("/test-accounts", async (context) => {
    await queue.queueTestAccounts(Date.now());
    return context.json({ queued: true });
  });
  return app;
}

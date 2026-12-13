import { Hono, type Context } from "hono";
import { GAME_ENVIRONMENTS } from "@bibliothecadao/launch-service/operator-api";
import { AccessDenied, verifyAccess, type AccessIdentity } from "./access";
import type { AuditLog } from "./audit";
import type { AdminConfig } from "./env";
import type { ChatModerationApi } from "../../realms/server/chat/moderation-api";
import { CHAT_ACTS, chatView, removedIn } from "./chat";
import { type Act, type Answer, LaunchService } from "./launch";
import { deploysView, gamesView } from "./views";

interface AdminDependencies {
  config: AdminConfig;
  audit: AuditLog;
  /** The environment's launch Worker, by its service binding. */
  launch: typeof fetch;
  chat: ChatModerationApi;
  /** Everything else: Access keys and the client's Pages. */
  send: typeof fetch;
  now: () => number;
}

type AdminContext = Context<{ Variables: { identity: AccessIdentity } }>;

/** Every write lives under this path. */
const ACTIONS = "/api/actions/";
const BODY_LIMIT = 16_000;
const NAME = /^[a-z0-9-]{1,64}$/;

interface Services {
  launch: LaunchService;
  chat: ChatModerationApi;
}

interface Action {
  method: "POST" | "PUT";
  /** The page's path for it, under ACTIONS; the catch-all run action is listed last so it matches last. */
  pattern: string;
  carriesBody: boolean;
  act: (services: Services, params: Record<string, string>, body: string | null) => Act | null;
}

/**
 * A write must come from the page itself. Browsers name a fetch's or a form's origin on every POST and PUT, so a write
 * whose Origin is not this Worker's was sent by another site riding the operator's Access cookie.
 */
const isFromThisPage = (context: Context) => context.req.header("origin") === new URL(context.req.url).origin;

const isGameEnvironment = (value: string | undefined) => GAME_ENVIRONMENTS.some((id) => id === value);
const named = (value: string | undefined): value is string => value !== undefined && NAME.test(value);

const launchAct = (
  launch: LaunchService,
  method: Action["method"],
  path: string,
  action: string,
  body: string | null = null,
): Act => ({
  action,
  request: { method, path, body: body && JSON.parse(body) },
  send: () => launch.write(method, path, body),
});

const WRITES: Action[] = [
  {
    method: "POST",
    pattern: "slots/:name/refund",
    carriesBody: false,
    act: ({ launch }, { name }) =>
      named(name) ? launchAct(launch, "POST", `/api/slots/${name}/refund`, `Refund slot ${name}`) : null,
  },
  {
    method: "PUT",
    pattern: "calendar/:phase",
    carriesBody: true,
    act: ({ launch }, { phase }, body) =>
      phase === "frontier"
        ? launchAct(launch, "PUT", `/api/factory/calendar/${phase}`, `Set ${phase} phase`, body)
        : null,
  },
  {
    method: "POST",
    pattern: "chat/:verb",
    carriesBody: true,
    act: ({ chat }, { verb }, body) =>
      Object.hasOwn(CHAT_ACTS, verb!) ? CHAT_ACTS[verb!]!(chat, JSON.parse(body!)) : null,
  },
  {
    method: "POST",
    pattern: ":kind/:game/:name/:verb",
    carriesBody: false,
    act: ({ launch }, { kind, game, name, verb }) =>
      isGameEnvironment(game) && named(name) && kind === "runs" && (verb === "continue" || verb === "delete")
        ? launchAct(launch, "POST", `/api/factory/${kind}/${game}/${name}/actions/${verb}`, `${verb} ${kind} ${name}`)
        : null,
  },
];

/** A request's body as the launch service will read it: absent, or one JSON object within the limit. */
const readBody = async (context: AdminContext, carriesBody: boolean): Promise<string | null> => {
  if (!carriesBody) return null;
  const text = await context.req.text();
  if (text.length > BODY_LIMIT) throw new Error("Request body is too large");
  const value: unknown = JSON.parse(text);
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error("Request body must be an object");
  return text;
};

export const adminApp = (dependencies: AdminDependencies) => {
  const { config, audit, send, now } = dependencies;
  const app = new Hono<{ Variables: { identity: AccessIdentity } }>();
  const launch = new LaunchService(config, dependencies.launch);
  const services: Services = { launch, chat: dependencies.chat };

  // Every API call proves its Access identity; a write also comes from the page, and on production from a writer.
  app.use("/api/*", async (context, next) => {
    try {
      if (context.req.path.startsWith(ACTIONS) && !isFromThisPage(context))
        throw new AccessDenied("Actions are sent from the admin page only");
      const identity = await verifyAccess(
        context.req.header("cf-access-jwt-assertion") ?? null,
        config.access,
        send,
        now(),
      );
      if (
        context.req.path.startsWith(ACTIONS) &&
        config.writers &&
        !config.writers.includes(identity.email.toLowerCase())
      )
        throw new AccessDenied("Production actions are open to the owner's list only");
      context.set("identity", identity);
    } catch (error) {
      if (error instanceof AccessDenied) return context.json({ error: error.message }, 403);
      throw error;
    }
    await next();
  });
  app.notFound((context) => context.json({ error: "Not Found" }, 404));

  app.get("/api/session", (context) =>
    context.json({ email: context.get("identity").email, environment: config.environment, other: config.other }),
  );
  app.get("/api/games", async (context) => context.json(await gamesView(config, launch)));
  app.get("/api/deploys", async (context) => context.json(await deploysView(config, launch, send)));
  app.get("/api/chat", async (context) =>
    context.json(await chatView(dependencies.chat, context.req.query("room") ?? null)),
  );
  app.get("/api/audit", async (context) => {
    const actions = await audit.latest(100);
    return context.json({ actions: actions.map((row) => ({ ...row, removed: removedIn(row) })) });
  });

  const write = (action: Action) => async (context: AdminContext) => {
    let act: Act | null;
    try {
      act = action.act(services, context.req.param(), await readBody(context, action.carriesBody));
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : String(error) }, 400);
    }
    if (!act) return context.notFound();
    const id = await audit.sent(
      {
        email: context.get("identity").email,
        environment: config.environment,
        action: act.action,
        request: JSON.stringify(act.request),
      },
      now(),
    );
    let answer: Answer;
    try {
      answer = await act.send();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await audit.failed(id, message);
      return context.json({ error: message }, 502);
    }
    await audit.answered(id, answer.status, answer.body).catch((error: unknown) => {
      console.error("admin audit: could not record an answer", id, error);
    });
    return new Response(answer.body, { status: answer.status, headers: { "content-type": "application/json" } });
  };

  for (const action of WRITES) app.on(action.method, `${ACTIONS}${action.pattern}`, write(action));

  return app;
};

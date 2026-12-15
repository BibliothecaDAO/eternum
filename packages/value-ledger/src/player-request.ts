export class PlayerRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
export interface PlayerIdentity {
  origin: string;
  authenticate(cookie: string): Promise<{ realmsId: string } | null>;
  accountForRealmsId(id: string): Promise<string | null>;
}

type PlayerRun = (player: { realmsId: string; account: string }) => Promise<unknown>;

export const playerRequest = (request: Request, identity: PlayerIdentity, run: PlayerRun): Promise<Response> =>
  answerPlayer(async () => {
    if (request.headers.get("origin") !== new URL(identity.origin).origin)
      throw new PlayerRequestError(403, "invalid_origin");
    return run(await signedInPlayer(request, identity));
  });

export const playerRead = (request: Request, identity: PlayerIdentity, run: PlayerRun): Promise<Response> =>
  answerPlayer(async () => run(await signedInPlayer(request, identity)));

async function signedInPlayer(request: Request, identity: PlayerIdentity) {
  const session = await identity.authenticate(request.headers.get("cookie") ?? "");
  if (!session) throw new PlayerRequestError(401, "unauthorized");
  const account = await identity.accountForRealmsId(session.realmsId);
  if (!account) throw new PlayerRequestError(403, "account_unavailable");
  return { realmsId: session.realmsId, account };
}

async function answerPlayer(answer: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await answer(), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return Response.json(
      { error: error instanceof PlayerRequestError ? error.code : "value_service_unavailable" },
      { status: error instanceof PlayerRequestError ? error.status : 503 },
    );
  }
}

export async function readPlayerBody<T>(request: Request, decode: (body: unknown) => T, error: string): Promise<T> {
  try {
    return decode(await request.json());
  } catch {
    throw new PlayerRequestError(400, error);
  }
}

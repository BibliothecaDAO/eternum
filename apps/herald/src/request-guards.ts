import { HERALD_GAME_FINALIZED_CLOSE } from "@bibliothecadao/eternum/game-sync";
import type { GameStreamSession } from "./game-stream";
import type { LiveWorld } from "./live-world";
import type { ResumeRequest } from "./stream-protocol";
import { loopWork } from "./loop-stall";
import { GameFinalizedError } from "./world-fold";

// A failure while serving one request or stream ends that request or stream, by name. It never reaches the process:
// one stale subscriber must not take a shard's Herald down for everyone.

export interface HeraldSocketData {
  gameId: string;
  actor?: string;
  visit?: string;
  session?: GameStreamSession;
}

interface HeraldSocket {
  data: HeraldSocketData;
  send(data: string, compress?: boolean): unknown;
  close(code?: number, reason?: string): void;
}

type StreamWorld = Pick<LiveWorld, "attach" | "detach" | "resume" | "selectActor">;

/**
 * A game stream's socket data, or a 404 when the shard holds no such game. The refusal comes before any socket is
 * upgraded or stream state is kept, so sockets for made-up game ids cost the Herald nothing.
 */
export function acceptGameStream(
  gameId: string,
  actor: string | undefined,
  live: Pick<LiveWorld, "hasGame">,
  visit?: string,
): HeraldSocketData | Response {
  if (!live.hasGame(gameId)) return Response.json({ error: "unknown_game", game_id: gameId }, { status: 404 });
  try {
    const acting = parseScopeAddress(actor);
    const visiting = parseScopeAddress(visit);
    return {
      gameId,
      ...(acting === undefined ? {} : { actor: acting }),
      ...(visiting === undefined ? {} : { visit: visiting }),
    };
  } catch (error) {
    return new Response(error instanceof Error ? error.message : String(error), { status: 400 });
  }
}

/** The stream socket's entries, each guarded: open attaches, a message resumes or selects an actor, close detaches. */
export function createStreamSocketHandlers(live: StreamWorld) {
  return {
    perMessageDeflate: true,
    closeOnBackpressureLimit: true,
    open: (socket: HeraldSocket) =>
      guardStream(socket, "open", () => {
        socket.data.session = live.attach(socket.data.gameId, socket, socket.data.actor, socket.data.visit);
      }),
    message: (socket: HeraldSocket, message: string | Buffer) =>
      guardStream(socket, "message", () => {
        if (!socket.data.session) throw new Error("Stream session is not attached");
        const request = JSON.parse(String(message)) as { type?: string; actor?: unknown; visit?: unknown };
        if (request.type !== "select_actor") return live.resume(socket.data.session, parseResume(message));
        if (request.actor === undefined) throw new Error("Invalid gameplay account");
        const actor = parseScopeAddress(request.actor);
        const visit = parseScopeAddress(request.visit);
        live.selectActor(socket.data.session, actor, visit);
        socket.data.actor = actor;
        socket.data.visit = visit;
      }),
    close: (socket: HeraldSocket) =>
      guardStream(socket, "close", () => {
        if (socket.data.session) live.detach(socket.data.session);
      }),
  };
}

export function parseScopeAddress(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || !/^0x[0-9a-f]{1,64}$/i.test(value)) throw new Error("Invalid gameplay account");
  const address = BigInt(value);
  if (address === 0n || address >= (1n << 251n) - 256n) throw new Error("Invalid gameplay account");
  return `0x${address.toString(16)}`;
}

/** Answers an HTTP request; a failure becomes a named 409 for a finalized game, else a 500, and is logged. */
export function answerSafely(
  request: Request,
  run: () => Response | Promise<Response> | undefined,
): Response | Promise<Response> | undefined {
  const refuse = (error: unknown): Response => {
    logRefusal({ event: "herald_request_failed", route: new URL(request.url).pathname, error });
    return error instanceof GameFinalizedError
      ? Response.json({ error: "game_finalized", game_id: error.gameId }, { status: 409 })
      : Response.json({ error: "internal_error" }, { status: 500 });
  };
  try {
    const answer = run();
    return answer instanceof Promise ? answer.catch(refuse) : answer;
  } catch (error) {
    return refuse(error);
  }
}

const parseResume = (message: string | Buffer): ResumeRequest => {
  const request = JSON.parse(String(message)) as Partial<ResumeRequest>;
  const seq = request.seq;
  if (
    request.type !== "resume" ||
    typeof request.epoch !== "string" ||
    !Number.isSafeInteger(seq) ||
    seq === undefined ||
    seq < 0
  ) {
    throw new Error("Expected resume{epoch,seq}");
  }
  return request as ResumeRequest;
};

function guardStream(socket: HeraldSocket, step: "open" | "message" | "close", run: () => void): void {
  loopWork.mark(`stream:${step}`);
  try {
    run();
  } catch (error) {
    logRefusal({ event: "herald_stream_refused", step, gameId: socket.data.gameId, actor: socket.data.actor, error });
    if (step === "close") return;
    if (error instanceof GameFinalizedError) socket.close(HERALD_GAME_FINALIZED_CLOSE, "game_finalized");
    // A close reason is limited to 123 bytes.
    else socket.close(1008, (error instanceof Error ? error.message : String(error)).slice(0, 120));
  }
}

function logRefusal({ error, ...context }: Record<string, unknown> & { error: unknown }): void {
  console.warn(JSON.stringify({ ...context, error: error instanceof Error ? error.message : String(error) }));
}

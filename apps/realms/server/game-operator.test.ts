import { expect, it, vi } from "vitest";
import RegistryOperator from "./game-operator";
import { operatorRelease } from "../../../packages/identity/src/game-release";

vi.mock("cloudflare:workers", () => ({
  WorkerEntrypoint: class {
    constructor(
      _ctx: unknown,
      readonly env: unknown,
    ) {}
  },
}));

it.each(["test-token", ""])(
  "sends the configured operator credential only on the HTTPS request (%s)",
  async (token) => {
    const requests: RequestInit[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      requests.push(init);
      const { id } = JSON.parse(String(init.body));
      return Response.json({
        jsonrpc: "2.0",
        id,
        result: { finality_status: "ACCEPTED_ON_L2", execution_status: "SUCCEEDED" },
      });
    });
    try {
      const operator = new RegistryOperator({} as ExecutionContext, {
        GAME_OPERATOR_RPC_URL: operatorRelease.rpc,
        ...(token && { GAME_OPERATOR_RPC_TOKEN: token }),
        GAME_GUARDIAN_KEY: "0x1",
        GAME_SUBMITTER_KEY: "0x2",
        GAME_SUBMITTER_ADDRESS: "0x3",
      });
      expect(await operator.submissionStatus("0x4")).toBe("accepted");
      expect(requests).toHaveLength(1);
      expect(requests[0]!.redirect).toBe("manual");
      expect(new Headers(requests[0]!.headers).get("authorization")).toBe(token ? `Bearer ${token}` : null);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

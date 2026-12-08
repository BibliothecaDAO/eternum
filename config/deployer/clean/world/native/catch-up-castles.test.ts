import { describe, expect, it } from "bun:test";
import { catchUpCalls, catchUpRealms } from "./catch-up-castles";

const structure = (entity_id: string, category: number, level: number) => ({
  value: { entity_id, base: { category, level } },
});

describe("castle catch-up", () => {
  it("re-rates every Settlement, City and Kingdom realm and no Empire or other structure", () => {
    const snapshot = {
      models: [
        {
          model: "Structure",
          rows: [
            structure("0x10", 1, 0),
            structure("0x11", 1, 1),
            structure("0x12", 1, 2),
            structure("0x13", 1, 3),
            structure("0x14", 2, 0),
          ],
        },
      ],
    };
    expect(catchUpRealms(snapshot as never)).toEqual([16n, 17n, 18n]);
  });

  it("sends the realms through the construction slot's authority call, 50 to a transaction", () => {
    const realms = Array.from({ length: 51 }, (_, index) => BigInt(index + 1));
    const calls = catchUpCalls("0xabc", 1, realms);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.contractAddress).toBe("0xabc");
    expect(calls[0]!.entrypoint).toBe("authority_call");
    expect(calls[0]!.calldata.slice(0, 6)).toEqual(["1", "3", "52", "1", "50", "1"]);
    expect(calls[1]!.calldata).toEqual(["1", "3", "3", "1", "1", "51"]);
  });
});

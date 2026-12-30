import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import type { NativeSchema } from "./schema";
import { schemaGrowthRefusals } from "./schema-growth";

const served = JSON.parse(readFileSync(new URL("../schema/schema.json", import.meta.url), "utf8")) as NativeSchema;

function changed(edit: (schema: NativeSchema) => void): string[] {
  const next = structuredClone(served);
  edit(next);
  return schemaGrowthRefusals(served, next);
}

const model = (schema: NativeSchema, name: string) => schema.models.find((candidate) => candidate.name === name)!;

function variants(schema: NativeSchema, name: string) {
  const type = schema.types[name];
  if (type?.type !== "enum") throw new Error(`${name} is not an enum`);
  return type.variants;
}

const TROOP_TIER = "world_native::troops::TroopTier";
const STORY = "world_native::ownership::Story";

describe("a running chain's schema only grows", () => {
  it("passes the same schema, an added model, an added event and a new enum variant", () => {
    expect(schemaGrowthRefusals(served, served)).toEqual([]);
    expect(
      changed((next) => {
        next.models.unshift({ ...structuredClone(model(next, "Structure")), name: "Structure2", identity: "0x1" });
        next.games.events.push({ name: "RowSet", prefix: ["0x1"], members: [] });
        variants(next, TROOP_TIER).push({ name: "T4", type: "()" });
        variants(next, STORY).unshift({ name: "Newest", type: "()", wireId: 9999 });
      }),
    ).toEqual([]);
  });

  it("passes a model that only explains its absence differently", () => {
    expect(changed((next) => Object.assign(model(next, "Guard"), { absence: undefined }))).toEqual([]);
  });

  it("refuses a removed model", () => {
    expect(changed((next) => (next.models = next.models.filter(({ name }) => name !== "Guard")))).toEqual([
      "model Guard removed",
    ]);
  });

  it("refuses a field added to, retyped in or moved inside a model", () => {
    const refusal = ["model ArmyDay changed"];
    expect(changed((next) => model(next, "ArmyDay").members.push({ name: "x", type: "core::integer::u8" }))).toEqual(
      refusal,
    );
    expect(changed((next) => (model(next, "ArmyDay").members[0]!.type = "core::integer::u32"))).toEqual(refusal);
    expect(changed((next) => model(next, "ArmyDay").keys.reverse())).toEqual(refusal);
  });

  it("refuses a change inside a type that rows carry", () => {
    expect(
      changed((next) => {
        const troops = next.types["world_native::troops::Troops"];
        if (troops?.type === "struct") troops.members.pop();
      }),
    ).toEqual(["type world_native::troops::Troops changed"]);
  });

  it("refuses a variant that loses its tag or its name", () => {
    expect(changed((next) => (variants(next, TROOP_TIER)[0]!.name = "First"))).toEqual([
      `type ${TROOP_TIER} changed its variant T1`,
    ]);
    const moved = variants(served, STORY)[0]!;
    expect(changed((next) => (variants(next, STORY)[0]!.wireId = 9999))).toEqual([
      `type ${STORY} changed its variant ${moved.name}`,
    ]);
  });

  it("refuses a removed event and a changed tile packing", () => {
    const [event] = served.games.events;
    expect(changed((next) => next.games.events.shift())).toEqual([
      `event ${event!.name} at ${event!.prefix.join(":")} removed`,
    ]);
    expect(changed((next) => (next.tilePackingConstants.BYTE_RANGE = "0x200"))).toEqual([
      "tilePackingConstants changed",
    ]);
  });

  it("leaves commands free: they belong to a release, not to stored rows", () => {
    expect(changed((next) => variants(next, "world_native::commands::Command").pop())).toEqual([]);
  });
});

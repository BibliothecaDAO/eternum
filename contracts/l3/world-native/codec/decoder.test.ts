import { describe, expect, it } from "bun:test";
import setFixture from "../schema/fixtures/row-set.json";
import memberFixture from "../schema/fixtures/row-member-set.json";
import deleteFixture from "../schema/fixtures/row-deleted.json";
import foreignFixture from "../schema/fixtures/foreign-emitter.json";
import malformedFixture from "../schema/fixtures/malformed-row.json";
import { NativeDecoder } from "./decoder";
import { battleEvent, manifest, raw, rowEvent, schema } from "./fixtures";
import { toJsonValue } from "./json";

const decoder = new NativeDecoder(manifest);

describe("native row decoder", () => {
  it("reads the generated fixtures of a set row, a set member and a deleted row", () => {
    const { key, value } = setFixture.expected;
    expect(toJsonValue(decoder.decode(raw(setFixture.raw)))).toEqual({
      kind: "set",
      model: "ExplorerTroops",
      key,
      value,
    });
    const member = decoder.decode(raw(memberFixture.raw));
    expect(member).toMatchObject({ kind: "update-member", model: "ExplorerTroops" });
    expect(toJsonValue(member.key)).toEqual(key);
    expect(toJsonValue(decoder.decode(raw(deleteFixture.raw)))).toEqual({
      kind: "delete",
      model: "ExplorerTroops",
      key,
    });
  });

  it("refuses a game's move to a release whose schema it does not hold", () => {
    const released = structuredClone(manifest);
    released.native.releases["3"] = { schema: "unavailable-schema", family: 1, previous: 1 };
    const pin = raw(rowEvent("GameRelease", ["1"], { release_id: 3n, created_release_id: 1n }));
    expect(() => new NativeDecoder(released).decode(pin)).toThrow(
      "Native release 3 requires unavailable schema unavailable-schema",
    );
  });

  it("rejects foreign emitters and malformed fixtures", () => {
    expect(() => decoder.decode(raw(foreignFixture.raw))).toThrow("Foreign native emitter");
    expect(() => decoder.decode(raw(malformedFixture.raw))).toThrow("Malformed native row span");
    expect(() => decoder.decode(raw({ ...setFixture.raw, from_address: "0x999" }))).toThrow("Foreign native emitter");
  });

  it("rejects out-of-range values, trailing data and unknown versions", () => {
    const invalid = structuredClone(setFixture.raw);
    invalid.data[4] = String(1n << 64n);
    expect(() => decoder.decode(raw(invalid))).toThrow("exceeds");
    expect(() => decoder.decode(raw({ ...setFixture.raw, data: [...setFixture.raw.data, "0x0"] }))).toThrow("trailing");
    const version = structuredClone(setFixture.raw);
    version.keys[2] = "0x2";
    expect(() => decoder.decode(raw(version))).toThrow("version");
  });

  it("reads each event at the version its compiled projection names, and refuses any other", () => {
    const battle = (version: string) => {
      const event = raw(battleEvent());
      const layout = schema.games.events.find((candidate) => candidate.name === "BattleEvent")!;
      event.keys[layout.prefix.length] = version;
      return event;
    };
    expect(schema.events.find((candidate) => candidate.name === "BattleEvent")!.version).toBe(2);
    expect(decoder.decode(battle("2")).kind).toBe("event");
    expect(() => decoder.decode(battle("1"))).toThrow("Unsupported native event version");
  });
});

it("decodes every declared row and member shape from Games", () => {
  const decoder = new NativeDecoder(manifest);
  const value = (type: string): string[] => {
    if (type === "()") return [];
    if (/^core::array::(?:Span|Array)::</.test(type)) return ["0"];
    const definition = schema.types[type];
    if (definition?.type === "struct") return definition.members.flatMap((member) => value(member.type));
    if (definition?.type === "enum")
      return [String(definition.variants[0].wireId ?? 0), ...value(definition.variants[0].type)];
    return ["1"];
  };
  for (const model of schema.models) {
    const from_address = manifest.world.address;
    const keys = model.keys.flatMap((member) =>
      member.name === model.emitterKey ? [from_address] : value(member.type),
    );
    const frame = (kind: string, values: string[], member?: string) => {
      const layout = schema.games.events.find((event) => event.name === kind)!;
      return raw({
        from_address,
        keys: [...layout.prefix, "1", model.identity, ...(member ? [member] : [])],
        data: [String(keys.length), ...keys, ...(kind === "RowDeleted" ? [] : [String(values.length), ...values])],
      });
    };
    if (model.derivedFrom) {
      for (const layout of ["RowSet", "RowDeleted", "RowMemberSet"])
        expect(() => decoder.decode(frame(layout, [], model.members[0]?.id))).toThrow(
          `Native model ${model.name} is derived-only from preset; row events are forbidden`,
        );
      continue;
    }
    expect(
      decoder.decode(
        frame(
          "RowSet",
          model.members.flatMap((member) => value(member.type)),
        ),
      ),
    ).toMatchObject({ kind: "set", model: model.name });
    if (schema.games.events.some(({ name }) => name === "RowDeleted"))
      expect(decoder.decode(frame("RowDeleted", []))).toMatchObject({ kind: "delete", model: model.name });
    for (const member of schema.games.events.some(({ name }) => name === "RowMemberSet") ? model.members : []) {
      expect(decoder.decode(frame("RowMemberSet", value(member.type), member.id))).toMatchObject({
        kind: "update-member",
        member: member.name,
        model: model.name,
      });
    }
  }
});

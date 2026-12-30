import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { assertEventsInSchema, eventLayouts, uniqueEventLayouts } from "./event-layouts.mjs";

test("Games carries no game catalog: its only enums are core types and its own event lists", async () => {
  const { abi } = JSON.parse(
    await readFile(new URL("../target/dev/world_native_Games.contract_class.json", import.meta.url), "utf8"),
  );
  const catalogs = abi
    .filter(({ type, name }) => type === "enum" && !name.startsWith("core::") && !name.endsWith("::Event"))
    .map(({ name }) => name);
  assert.deepEqual(catalogs, []);
});

test("Games exposes the published player frame and roles", async () => {
  const { abi } = JSON.parse(
    await readFile(new URL("../target/dev/world_native_Games.contract_class.json", import.meta.url), "utf8"),
  );
  const methods = abi.flatMap((entry) => (entry.type === "interface" ? entry.items : [entry]));
  const method = (name) => {
    const matches = methods.filter((entry) => entry.name === name);
    assert.equal(matches.length, 1, `Expected one Games ${name}`);
    return matches[0];
  };
  assert.deepEqual(method("play").inputs, [
    { name: "game_id", type: "core::integer::u32" },
    { name: "release_id", type: "core::integer::u32" },
    { name: "command", type: "core::array::Span::<core::felt252>" },
  ]);
  assert.deepEqual(method("play").outputs, []);
  assert.deepEqual(
    method("constructor").inputs.map(({ name }) => name),
    [
      "owner",
      "account_class",
      "guardian_public_key",
      "release_id",
      "release",
      "classes",
      "vrf_public_key",
      "l2_gas_bound",
    ],
  );
  for (const name of [
    "owner",
    "launcher",
    "ledger_operator",
    "set_launcher",
    "set_ledger_operator",
    "join",
    "set_guardian",
    "approve_account_class",
    "set_randomness",
    "upgrade",
    "create_game",
    "release_classes",
    "view_call",
    "authority_call",
  ])
    method(name);
  assert.deepEqual(method("create_game").inputs, [
    { name: "params", type: "world_native::registrar::CreateGameParams" },
  ]);
  assert.equal(
    abi.some(({ name }) => name === "world_native::registrar::RosterPlayer"),
    false,
  );
  for (const retired of [
    "register_preset",
    "publish_frontier_pool",
    "post_frontier_top",
    "award_frontier_prize",
    "grant_labor",
    "labor_grant",
    "player_points",
    "game_result",
  ])
    assert.equal(
      methods.some(({ name }) => name === retired),
      false,
      `${retired} is retired`,
    );
  assert.deepEqual(method("sweep_lords").inputs, [
    { name: "game_id", type: "core::integer::u32" },
    { name: "structure_id", type: "core::integer::u64" },
  ]);
  assert.equal(
    methods.some(({ name }) => name === "lords_budget"),
    false,
  );
  assert.equal(
    methods.some(({ name }) =>
      /recorded_execution|execution_head|actor_nonce|open_epoch|reveal_epoch/.test(name ?? ""),
    ),
    false,
  );
});

function abi(contract, type) {
  return [
    {
      type: "event",
      name: `${contract}::Event`,
      kind: "enum",
      variants: [{ name: "RowSet", type: `${contract}::RowSet`, kind: "nested" }],
    },
    { type: "event", name: `${contract}::RowSet`, kind: "struct", members: [{ name: "value", type, kind: "data" }] },
  ];
}

test("libraries sharing a Games selector must agree on every wire member", () => {
  const first = eventLayouts(abi("MapLogic", "core::felt252"));
  const same = eventLayouts(abi("TroopsLogic", "core::felt252"));
  assert.deepEqual(uniqueEventLayouts([...first, ...same]), first);
  const different = eventLayouts(abi("TroopsLogic", "core::integer::u256"));
  assert.throws(() => uniqueEventLayouts([...first, ...different]), /Conflicting event layout/);
  assert.throws(
    () => eventLayouts([...abi("MapLogic", "core::felt252"), ...abi("MapLogic", "core::integer::u256")]),
    /Conflicting event definition/,
  );
});

test("a family's event must be one the shared schema decodes", () => {
  const row = { name: "RowSet", prefix: ["0x1"], members: [{ name: "model", type: "core::felt252", kind: "key" }] };
  assert.doesNotThrow(() => assertEventsInSchema([row], [structuredClone(row)]));
  assert.throws(() => assertEventsInSchema([row], [{ ...row, prefix: ["0x2"] }]), /RowSet at 0x2/);
  assert.throws(() => assertEventsInSchema([row], [{ ...row, members: [] }]), /RowSet at 0x1/);
});

import { mapCenter } from "@bibliothecadao/eternum";
import type { HeraldHistoryEvent } from "@bibliothecadao/eternum/game-sync";
import { lifetimeOf } from "@bibliothecadao/notifications";
import { deepSites } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { attackedSiteOf, guardAttacksOn, isStanding } from "./guard-attack";

const PLAYER = "0x00a1";
const OFFSET = 1000;
const NOW = 1_800_000_000;
const [site] = deepSites;

const battle = (value: Partial<Record<string, unknown>>): HeraldHistoryEvent => ({
  block_number: 1,
  event_index: 0,
  game_id: "7",
  model: "BattleEvent",
  transaction_hash: "0x1",
  transaction_index: 0,
  value: {
    defender_id: "90",
    defender_owner: "12",
    defender: { player: "0xa1", before: "800", after: "350" },
    coord: { alt: false, x: String(mapCenter(OFFSET) + 14), y: String(mapCenter(OFFSET) - 3) },
    timestamp: String(NOW - 600),
    ...value,
  },
});
const sites = (entity_id: string) => ({
  models: [
    { model: "DeepSite", rows: [{ key: "1", value: { entity_id, kind: site!.id } }] },
    { model: "SliceRules", rows: [{ key: "1", value: { map_center_offset: OFFSET } }] },
  ],
});

it("names the site whose guard was hit last, and where the map opens on it", () => {
  const attacks = guardAttacksOn(
    [battle({ timestamp: String(NOW - 3000) }), battle({ defender: { player: "0xa1", before: "350", after: "0" } })],
    PLAYER,
  );
  expect(attackedSiteOf(attacks, sites("90"))).toEqual({
    kind: "guard-fell",
    siteId: 90n,
    siteName: site!.name,
    at: (NOW - 600) * 1000,
    x: mapCenter(OFFSET) + 14,
    y: mapCenter(OFFSET) - 3,
    col: 14,
    row: -3,
  });
});

it("tells nothing of the player's own attacks, of beasts beaten, or of a fight away from the Deep's sites", () => {
  const others = [battle({ defender: { player: "0xb2", before: "5", after: "1" } }), battle({ defender_owner: "0" })];
  expect(guardAttacksOn(others, PLAYER)).toEqual([]);
  expect(attackedSiteOf(guardAttacksOn([battle({})], PLAYER), sites("91"))).toBeNull();
});

it("stands until the player goes there or the alert's own life ends", () => {
  const attack = { kind: "guard-attacked", siteId: 90n, at: NOW * 1000, x: 0, y: 0 } as const;
  const life = lifetimeOf("guard-attacked") / 1000;
  expect(isStanding(attack, 0, NOW + life - 1)).toBe(true);
  expect(isStanding(attack, 0, NOW + life)).toBe(false);
  expect(isStanding(attack, attack.at, NOW)).toBe(false);
});

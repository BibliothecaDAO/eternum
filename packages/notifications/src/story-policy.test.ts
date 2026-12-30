import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { includesStoryNotification, storyNotificationRule, storyRecipients } from "./story-policy";
import { EVERY_KIND_OFF, parseNotificationPreferenceChange, parseNotificationPreferences } from "./preferences";

it("covers every native story with the catalog kind that carries it", () => {
  const schema = JSON.parse(
    readFileSync(new URL("../../../contracts/l3/world-native/schema/schema.json", import.meta.url), "utf8"),
  );
  const event = schema.events.find((event: { name: string }) => event.name === "StoryEvent");
  const storyType = event.event.members.find((member: { name: string }) => member.name === "story").type;
  const variants = schema.types[storyType].variants.map((variant: { name: string }) => variant.name);
  const nativeKinds = {
    "guard-attacked": ["BattleEvent", "RaidEvent"],
    "site-lost": ["StructureCapturedStory"],
    "season-results": ["BlitzFinalized"],
    deliveries: ["ResourceReceiveArrivalStory", "ResourceTransferStory"],
    // The player's own taps: the Feed and the Log tell them.
    excluded: [
      "ProductionStory",
      "BuildingPaymentStory",
      "ResourceBurnStory",
      "ExplorerCreateStory",
      "ExplorerAddStory",
      "ExplorerDeleteStory",
      "GuardAddStory",
      "GuardDeleteStory",
      "SitePayout",
      "RelicCollected",
      "ExplorationReward",
      "TroopsTransferred",
      "RealmCreatedStory",
      "SpireDiscovered",
      "BuildingPlacementStory",
      "StructureLevelUpStory",
      "LordsWithdrawn",
      "SiteUsed",
      "GiftSealBought",
      "PetFreed",
    ],
  };
  expect([...variants, "BattleEvent", "RaidEvent"].sort()).toEqual(Object.values(nativeKinds).flat().sort());
  for (const [kind, stories] of Object.entries(nativeKinds)) {
    for (const story of stories) {
      const rule = storyNotificationRule(story);
      expect("excluded" in rule ? "excluded" : rule.kind, story).toBe(kind);
      if (kind === "excluded") continue;
      expect(includesStoryNotification({ [kind]: true }, story, "eternum"), `${story} on`).toBe(true);
      expect(includesStoryNotification({ [kind]: false }, story, "eternum"), `${story} off`).toBe(false);
    }
  }
});

it("knows no retired Dojo story: a variant the chain no longer emits is unknown", () => {
  expect(() => storyNotificationRule("BattleStory")).toThrow("Unknown notification story: BattleStory");
  expect(() => storyNotificationRule("AttributeChosen")).toThrow("Unknown notification story: AttributeChosen");
});

it("uses event-time recipients, normalizes duplicates, and excludes neutral addresses", () => {
  const battle = { attacker: { player: "0x0001" }, defender: { player: 2n } };
  expect(storyRecipients("BattleEvent", "0x003", battle)).toEqual(["0x1", "0x2"]);
  expect(storyRecipients("RaidEvent", "0x003", { player: "0x01", target_owner: "2" })).toEqual(["0x1", "0x2"]);
  // Goods sent: only the receiver hears of them, and nobody of goods moved between their own holdings.
  expect(
    storyRecipients("ResourceTransferStory", "0x003", {
      from_entity_owner_address: "0x01",
      to_entity_owner_address: "2",
    }),
  ).toEqual(["0x2"]);
  expect(
    storyRecipients("ResourceTransferStory", "0x003", {
      from_entity_owner_address: "0x02",
      to_entity_owner_address: "2",
    }),
  ).toEqual([]);
  expect(storyRecipients("BlitzFinalized", "0x003", battle)).toEqual(["0x3"]);
  expect(storyRecipients("SitePayout", "0x003", { explorer_id: 7 })).toEqual([]);
  expect(storyRecipients("BattleEvent", "0xff", { attacker: { player: "0x1" }, defender: { player: "0x01" } })).toEqual(
    ["0x1"],
  );
  expect(storyRecipients("BattleEvent", "0xff", { attacker: { player: "0x0" }, defender: { player: "0x2" } })).toEqual([
    "0x2",
  ]);
  expect(() => storyRecipients("BattleEvent", "0x1", { attacker: {}, defender: {} })).toThrow("event-time");
  expect(() => storyRecipients("BlitzFinalized", "garbage", {})).toThrow();
});

it("validates the versioned preference boundary without accepting owner overrides or invalid revisions", () => {
  expect(parseNotificationPreferences({ owner: "0x1", choices: { "guard-fell": false }, revision: 0 })).toEqual({
    owner: "0x1",
    choices: { "guard-fell": false },
    revision: 0,
  });
  for (const change of [
    { choices: { "guard-fell": "yes" }, revision: 0 },
    { choices: {}, revision: -1 },
    { choices: {}, revision: 0.5 },
    { choices: {}, revision: "1" },
    { level: "all", revision: 0 },
  ]) {
    expect(() => parseNotificationPreferenceChange(change)).toThrow("invalid_preferences");
  }
});

it("excludes unknown variants in production and diagnoses them in development", () => {
  try {
    vi.stubEnv("NODE_ENV", "production");
    expect(includesStoryNotification({}, "FutureStory", "blitz")).toBe(false);
    expect(storyRecipients("FutureStory", "0x1", {})).toEqual([]);
    vi.stubEnv("NODE_ENV", "development");
    expect(() => includesStoryNotification({}, "FutureStory", "blitz")).toThrow("Unknown notification story");
  } finally {
    vi.unstubAllEnvs();
  }
});

it("routes native battles and raids to the owners recorded in the event", () => {
  expect(includesStoryNotification({}, "BattleEvent", "blitz")).toBe(true);
  expect(storyRecipients("BattleEvent", null, { attacker: { player: "0x11" }, defender: { player: "0x12" } })).toEqual([
    "0x11",
    "0x12",
  ]);
  expect(storyRecipients("RaidEvent", null, { player: "0x11", target_owner: "0x12" })).toEqual(["0x11", "0x12"]);
});

it("notifies both owners for player capture, excluding the zero bandit owner", () => {
  expect(storyRecipients("StructureCapturedStory", "0x222", { previous_owner: "0x111" })).toEqual(["0x222", "0x111"]);
  expect(storyRecipients("StructureCapturedStory", "0x222", { previous_owner: "0x0" })).toEqual(["0x222"]);
});

it("pushes the story path's fights only in Blitz and Eternum: a Frontier guard fight is told by the Deep attack alerts", () => {
  for (const story of ["BattleEvent", "RaidEvent", "StructureCapturedStory"]) {
    expect(includesStoryNotification({}, story, "frontier")).toBe(false);
    for (const mode of ["blitz", "eternum"] as const)
      expect(includesStoryNotification({}, story, mode), `${story} in ${mode}`).toBe(true);
    expect(includesStoryNotification(EVERY_KIND_OFF, story, "blitz")).toBe(false);
  }
  expect(includesStoryNotification({}, "BlitzFinalized", "frontier")).toBe(false);
  expect(includesStoryNotification({}, "BlitzFinalized", "blitz")).toBe(true);
  expect(includesStoryNotification({ deliveries: true }, "ResourceTransferStory", "frontier")).toBe(false);
  expect(includesStoryNotification({}, "ResourceTransferStory", "eternum")).toBe(false);
  expect(includesStoryNotification({ deliveries: true }, "ResourceTransferStory", "eternum")).toBe(true);
});

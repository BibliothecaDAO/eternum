import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { includesStoryNotification, storyNotificationRule, storyRecipients } from "./story-policy";
import { NOTIFICATION_LEVELS, parseNotificationPreferenceChange, parseNotificationPreferences } from "./preferences";

it("covers every native story and tests every cumulative level", () => {
  const schema = JSON.parse(
    readFileSync(new URL("../../../contracts/l3/world-native/schema/schema.json", import.meta.url), "utf8"),
  );
  const event = schema.events.find((event: { name: string }) => event.name === "StoryEvent");
  const storyType = event.event.members.find((member: { name: string }) => member.name === "story").type;
  const variants = schema.types[storyType].variants.map((variant: { name: string }) => variant.name);
  const nativeLevels = {
    important: ["BattleEvent", "RaidEvent", "StructureCapturedStory", "BlitzFinalized"],
    all: ["ResourceReceiveArrivalStory", "ResourceTransferStory", "RelicCollected"],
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
      "ExplorationReward",
      "TroopsTransferred",
      "RealmCreatedStory",
      "SpireDiscovered",
      "BuildingPlacementStory",
      "StructureLevelUpStory",
      "LordsWithdrawn",
      "SiteUsed",
      "GiftSealBought",
    ],
  };
  expect([...variants, "BattleEvent", "RaidEvent"].sort()).toEqual(Object.values(nativeLevels).flat().sort());
  for (const [minimum, stories] of Object.entries(nativeLevels)) {
    for (const story of stories) {
      expect(storyNotificationRule(story)).toBeDefined();
      for (const level of NOTIFICATION_LEVELS) {
        const expected =
          minimum !== "excluded" && NOTIFICATION_LEVELS.indexOf(level) >= NOTIFICATION_LEVELS.indexOf(minimum as "all");
        const mode = story === "RelicCollected" ? "frontier" : "blitz";
        expect(includesStoryNotification(level, story, mode), `${story} at ${level}`).toBe(expected);
      }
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
  expect(parseNotificationPreferences({ owner: "0x1", level: "off", revision: 0 })).toEqual({
    owner: "0x1",
    level: "off",
    revision: 0,
  });
  for (const change of [
    { level: "urgent", revision: 0 },
    { level: "all", revision: -1 },
    { level: "all", revision: 0.5 },
    { level: "all", revision: "1" },
    { level: "off", revision: 0, owner: "0x2" },
  ]) {
    expect(() => parseNotificationPreferenceChange(change)).toThrow("invalid_preferences");
  }
});

it("excludes unknown variants in production and diagnoses them in development", () => {
  try {
    vi.stubEnv("NODE_ENV", "production");
    expect(includesStoryNotification("all", "FutureStory", "blitz")).toBe(false);
    expect(storyRecipients("FutureStory", "0x1", {})).toEqual([]);
    vi.stubEnv("NODE_ENV", "development");
    expect(() => includesStoryNotification("all", "FutureStory", "blitz")).toThrow("Unknown notification story");
  } finally {
    vi.unstubAllEnvs();
  }
});

it("routes native battles and raids to the owners recorded in the event", () => {
  expect(includesStoryNotification("important", "BattleEvent", "blitz")).toBe(true);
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

it("pushes fights between players only where players fight: never in Frontier, whatever the level", () => {
  for (const story of ["BattleEvent", "RaidEvent", "StructureCapturedStory"]) {
    for (const level of NOTIFICATION_LEVELS) expect(includesStoryNotification(level, story, "frontier")).toBe(false);
    for (const mode of ["blitz", "eternum"] as const)
      expect(includesStoryNotification("important", story, mode), `${story} in ${mode}`).toBe(true);
  }
  // Everything else a Frontier player is pushed is the same as anywhere.
  expect(includesStoryNotification("important", "BlitzFinalized", "frontier")).toBe(true);
  expect(includesStoryNotification("all", "ResourceTransferStory", "frontier")).toBe(true);
});

it("tells the owner whether a found relic extended or ended an active effect", () => {
  const rule = storyNotificationRule("RelicCollected");
  if ("excluded" in rule) throw new Error(rule.excluded);
  expect(includesStoryNotification("all", "RelicCollected", "blitz")).toBe(false);
  expect(storyRecipients("RelicCollected", "0x0003", {})).toEqual(["0x3"]);
  const copy = (outcome: string, found: number, previous: number, result: number) =>
    rule.copy({
      payload: {
        kind: { StaminaRegen: {} },
        outcome: { [outcome]: {} },
        found_rank: found,
        previous_rank: previous,
        result_rank: result,
      },
    });
  expect(copy("ExtendedActive", 3, 3, 3)).toEqual({
    title: "Relic extended",
    body: "your active Stamina III gained time.",
  });
  expect(copy("ReplacedActive", 4, 3, 4)).toEqual({
    title: "Active relic ended",
    body: "your active Stamina III ended; the Stamina IV found is carried unused.",
  });
  expect(copy("DiscardedActive", 3, 5, 5)).toEqual({
    title: "Relic lost",
    body: "the Stamina III found was lost; your active Stamina V continues.",
  });
  expect(copy("Merged", 3, 3, 4)).toEqual({
    title: "Relics merged",
    body: "your army now carries Stamina IV.",
  });
  expect(copy("Replaced", 4, 3, 4)).toEqual({
    title: "Relic replaced",
    body: "your army now carries Stamina IV, replacing Stamina III.",
  });
  expect(copy("Discarded", 3, 5, 5)).toEqual({
    title: "Relic lost",
    body: "the Stamina III found was lost; your army keeps Stamina V.",
  });
  expect(copy("Collected", 4, 0, 4)).toEqual({
    title: "Relic collected",
    body: "your army now carries Stamina IV.",
  });
});

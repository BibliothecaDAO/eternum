import { mapCenter } from "@bibliothecadao/eternum";
import { lifetimeOf } from "@bibliothecadao/notifications";
import { deepSites } from "@bibliothecadao/types";
import { realmsAccountAddress } from "@realms-world/identity/account";
import { useIsFetching } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => ({ url: "https://herald.test" }),
}));

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { buildPlayHref } from "@/play/navigation/play-route";
import type { DirectoryGame } from "@/shell/herald";
import { leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";

import { useGuardAttack } from "./guard-attack";

const GUARDIAN = { accountClassHash: "0x4", approver: "0x3" };
const REALMS_ID = "0x2";
const OWN = realmsAccountAddress(REALMS_ID, GUARDIAN.accountClassHash, GUARDIAN.approver);
const GAME = { chainId: "0x1ab9", game_id: 7, status: "Live" } as DirectoryGame;
const OFFSET = 1000;
const NOW = 1_800_000_000;
const HIT_AT = NOW - 600;
const [site] = deepSites;
const READING = "reading";
const NOTHING = "nothing";

const battle = (value: object = {}) => ({
  model: "BattleEvent",
  value: {
    defender_id: "90",
    defender_owner: "12",
    defender: { player: OWN, before: "800", after: "350" },
    coord: { alt: false, x: String(mapCenter(OFFSET) + 14), y: String(mapCenter(OFFSET) - 3) },
    timestamp: String(HIT_AT),
    ...value,
  },
});
const served = { battles: [] as object[], siteId: "90" };

beforeEach(() => {
  served.battles = [battle()];
  served.siteId = "90";
  localStorage.clear();
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: REALMS_ID },
      user: { id: REALMS_ID, realmsId: REALMS_ID, address: null, name: "player", email: "player@test" },
    },
  });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const answers: Record<string, () => object> = {
      "/api/guardian": () => GUARDIAN,
      "/games/7/history": () => ({ items: served.battles, next_cursor: null }),
      "/games/7/snapshot": () => ({
        models: [
          { model: "DeepSite", rows: [{ key: "1", value: { entity_id: served.siteId, kind: site!.id } }] },
          { model: "SliceRules", rows: [{ key: "1", value: { map_center_offset: OFFSET } }] },
        ],
      }),
    };
    asked.push(pathname);
    return Response.json(answers[pathname]?.() ?? {});
  });
});
const asked: string[] = [];

afterEach(async () => {
  await leaveLauncherPages();
  asked.length = 0;
  vi.unstubAllGlobals();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const News = ({ now }: { now: number }) => {
  const attack = useGuardAttack(GAME, now);
  const isReading = useIsFetching() > 0;
  return attack ? (
    <button onClick={attack.markSeen}>{[attack.kind, attack.siteName, attack.href].join(" ")}</button>
  ) : (
    <p>{isReading ? READING : NOTHING}</p>
  );
};
const openAt = async (now: number) => {
  const { page } = await openLauncherPage({ "/": <News now={now} /> }, { at: "/", land: false });
  return page;
};
const told = (kind: string) =>
  [kind, site!.name, buildPlayHref({ chainId: GAME.chainId, gameId: 7, scene: "map", col: 14, row: -3 })].join(" ");

it("names the site whose guard was hit last, and where the map opens on it", async () => {
  served.battles = [
    battle({ timestamp: String(NOW - 3000) }),
    battle({ defender: { player: OWN, before: "350", after: "0" } }),
  ];
  const page = await openAt(NOW);
  await settled(() => expect(page.textContent).toBe(told("guard-fell")));
});

it.each([
  ["another player's guard", [battle({ defender: { player: "0xb2", before: "5", after: "1" } })], "90"],
  ["a beast beaten", [battle({ defender_owner: "0" })], "90"],
  ["a fight away from the Deep's sites", [battle()], "91"],
])("tells nothing of %s", async (_, battles, siteId) => {
  Object.assign(served, { battles, siteId });
  const page = await openAt(NOW);
  await settled(() => expect(asked).toContain("/games/7/history"));
  await settled(() => expect(page.textContent).toBe(NOTHING));
});

it("stands until the alert's own life ends", async () => {
  const life = lifetimeOf("guard-attacked") / 1000;
  const page = await openAt(HIT_AT + life - 1);
  await settled(() => expect(page.textContent).toBe(told("guard-attacked")));
  const later = await openAt(HIT_AT + life);
  await settled(() => expect(asked.filter((path) => path === "/games/7/snapshot")).toHaveLength(2));
  await settled(() => expect(later.textContent).toBe(NOTHING));
});

it("goes once the player went there, and stays gone on the next visit", async () => {
  const page = await openAt(NOW);
  await settled(() => expect(page.textContent).toBe(told("guard-attacked")));
  await press(page, site!.name);
  expect(page.textContent).toBe(NOTHING);
  const again = await openAt(NOW);
  await settled(() => expect(asked.filter((path) => path === "/games/7/snapshot")).toHaveLength(2));
  await settled(() => expect(again.textContent).toBe(NOTHING));
});

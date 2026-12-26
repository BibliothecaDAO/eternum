import { expect, it, vi } from "vitest";

import { PROFILE_PATH } from "@/shell/profile/settings-route";

import type { HomeFacts } from "./home-screen";
import { thingWaysOf } from "./use-pressed-things";

const door = (href: string) => ({ word: href, iconUrl: "", href });
const doors = { shop: door("/shop"), season: door("/season") } as HomeFacts["doors"];

it("leads each of Home's places where its own door leads, and the spire where Play does", () => {
  const [follow, press] = [vi.fn(), vi.fn()];
  const ways = thingWaysOf({ doors, follow, play: { word: "", note: null, press } } as unknown as HomeFacts)!;
  ways.castle();
  ways.shop();
  ways.season();
  expect(follow.mock.calls).toEqual([[PROFILE_PATH], ["/shop"], ["/season"]]);
  expect(press).not.toHaveBeenCalled();
  ways.spire();
  expect(press).toHaveBeenCalledOnce();
});

it("leads nowhere before Home's doors are known", () => {
  expect(thingWaysOf({ doors: null } as HomeFacts)).toBeNull();
});

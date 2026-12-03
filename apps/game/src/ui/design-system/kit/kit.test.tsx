import { formatDuration } from "@bibliothecadao/types";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClockLine } from "./clock-line";
import { DayDial } from "./day-dial";
import { ListRow } from "./list-row";
import { Pill } from "./pill";
import { Portrait } from "./portrait";
import { shortfallLine, staminaShortfall } from "./reasons";
import { Sheet } from "./sheet";
import { pushPage } from "./sheet-closes";
import { StoreBar } from "./store-bar";
import { dayEnds, dayLeft, needsOverLimit, OPENING_WORDS, phraseText, tomorrowLasts, type OpeningRules } from "./words";

const text = (markup: string) => new DOMParser().parseFromString(markup, "text/html").body.textContent ?? "";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  act(() => root.unmount());
  host.remove();
  // A sheet closed steps back off its history entry a moment later: that step lands here, not in the next test.
  await vi.waitFor(() =>
    expect((window.history.state as { kitSheets?: string[] } | null)?.kitSheets ?? []).toEqual([]),
  );
});

describe("the clock", () => {
  it("says when today ends, the time left and tomorrow's length, and dashes what it does not know", () => {
    const endsAt = new Date(2026, 9, 7, 21, 40).getTime() / 1000;
    const line = text(
      renderToStaticMarkup(
        <ClockLine endsAt={endsAt} secondsLeft={7 * 3600 + 14 * 60} tomorrowSeconds={12 * 3600} tone="calm" />,
      ),
    );
    expect(line).toBe("Day ends21:40·7h 14mleft·Tomorrow lasts12h");
    const unknown = text(
      renderToStaticMarkup(
        <ClockLine endsAt={undefined} secondsLeft={undefined} tomorrowSeconds={undefined} tone="calm" />,
      ),
    );
    expect(unknown).toBe("Day ends—·—left·Tomorrow lasts—");
  });

  it("draws the day in its dial, a dash before the day is known", () => {
    expect(renderToStaticMarkup(<DayDial day={12} shareLeft={0.4} tone="calm" />)).toContain('aria-label="Day 12"');
    expect(text(renderToStaticMarkup(<DayDial day={undefined} shareLeft={undefined} tone="calm" />))).toBe("—");
  });
});

describe("stores and prices", () => {
  it("fills a store bar to its share of the limit, and keeps the room empty for a store with no limit", () => {
    expect(renderToStaticMarkup(<StoreBar amount={9_000} limit={18_000} tone="calm" />)).toContain("width:50%");
    expect(renderToStaticMarkup(<StoreBar amount={20_000} limit={18_000} tone="ember" />)).toContain("width:100%");
    expect(renderToStaticMarkup(<StoreBar amount={undefined} limit={18_000} tone="calm" />)).toContain("width:0%");
    expect(renderToStaticMarkup(<StoreBar amount={5} tone="calm" />)).not.toContain("meter");
  });
});

describe("a shortfall's line", () => {
  it("names what is counted, with the exact wait", () => {
    expect(shortfallLine({ kind: "short", of: "labor", held: 9_640, need: 15_000, wait: 10 * 3600 + 44 * 60 })).toBe(
      "Needs 15K Labor, have 9,640 · in 10h 44m",
    );
  });

  it("says an army's stamina shortfall in the same line, its short wait to the second", () => {
    expect(staminaShortfall(13, 50, 111)).toBe("Needs 50 stamina, have 13 · in 1m 51s");
    expect(staminaShortfall(13, 50, 47)).toBe("Needs 50 stamina, have 13 · in 47s");
    expect(staminaShortfall(2, 30, 28 * 120)).toBe("Needs 30 stamina, have 2 · in 56m");
    expect(staminaShortfall(5, 20)).toBe("Needs 20 stamina, have 5");
  });

  it("formats Deep tutorial tick duration with formatDuration instead of raw seconds", () => {
    const rules: OpeningRules = {
      ownAspect: 1,
      knightsPerSecond: 1,
      troopsAtHome: 500,
      deepTickSeconds: 3_600,
      deepLossPerTick: 200,
      spireDepthFactor: 2,
      staminaPerSecond: 1 / 120,
      staminaRefillFragments: 10,
      relicMinutesPerTier: 15,
      scoutExploreStamina: 15,
      exploreStamina: 30,
    };
    const deepLine = OPENING_WORDS.lines.deep(rules);
    expect(deepLine).toContain(formatDuration(3_600));
    expect(deepLine).not.toContain("3,600");
    expect(deepLine).not.toContain("seconds");
  });

  it("counts a store's own limit in the same line", () => {
    expect(shortfallLine({ kind: "short", of: "labor", counted: "limit", held: 18_000, need: 24_000 })).toBe(
      needsOverLimit("24K", "Labor", "18K"),
    );
    expect(shortfallLine({ kind: "short", of: "essence", held: undefined, need: 48_000 })).toBe(
      "Needs 48K Essence, have —",
    );
  });

  it("never reads a shortfall as met where both sides round alike", () => {
    const line = (held: number, need: number) => shortfallLine({ kind: "short", of: "labor", held, need });
    expect(line(28.1, 28.15)).toBe("Needs 28.2 Labor, have 28.1");
    expect(line(12_440, 12_449)).toBe("Needs 12,449 Labor, have 12,440");
    expect(line(0.555, 0.556)).toBe("Needs 0.556 Labor, have 0.555");
  });
});

describe("Pill", () => {
  it("runs its step when it is a button, and crosses out the icon of a prize that does not come", () => {
    const onClick = vi.fn();
    act(() =>
      root.render(
        <Pill as="button" size="lg" tone="muted" icon="refresh" onClick={onClick}>
          Another wallet
        </Pill>,
      ),
    );
    act(() => host.querySelector("button")!.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(
      renderToStaticMarkup(
        <Pill size="lg" tone="muted" icon="lords" struck>
          No LORDS
        </Pill>,
      ),
    ).toContain("bg-kit-red");
  });
});

describe("Portrait", () => {
  it("shows the chosen portrait, else the account's stock one, and a dash for a player not named", () => {
    const chosen = renderToStaticMarkup(<Portrait account="0x1" portrait="04" size={28} weight={1.5} />);
    expect(chosen).toContain('src="/images/avatars/04.png"');
    expect(renderToStaticMarkup(<Portrait account="0x1" size={28} weight={1.5} />)).toMatch(
      /src="\/images\/avatars\/[^"]+\.png"/,
    );
    expect(renderToStaticMarkup(<Portrait portrait="04" size={24} weight={2} />)).toContain("width:24px");
    expect(text(renderToStaticMarkup(<Portrait.Empty />))).toBe("—");
  });
});

describe("ListRow", () => {
  it("taps as a whole when it opens something, with no arrow, and only shows otherwise", () => {
    const onClick = vi.fn();
    act(() => root.render(<ListRow onClick={onClick} title="Settings" />));
    const button = host.querySelector("button");
    expect(button?.getAttribute("type")).toBe("button");
    expect(button?.textContent).toBe("Settings");
    expect(button?.querySelector("[data-icon]")).toBeNull();
    act(() => button?.click());
    expect(onClick).toHaveBeenCalledOnce();
    const shown = renderToStaticMarkup(<ListRow title="Music" trailing={<input />} />);
    expect(shown).toMatch(/^<div /);
  });

  it("opens another site in a new tab, and says the reader's own row", () => {
    const link = renderToStaticMarkup(<ListRow href="https://realms.world" current title="Guide" />);
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain('aria-current="true"');
  });
});

describe("Sheet", () => {
  const renderSheet = (onClose: () => void) =>
    act(() =>
      root.render(
        <Sheet label="Deploy" onClose={onClose}>
          <p>rows</p>
        </Sheet>,
      ),
    );

  it("closes from its handle, a tap on the stage and Escape", () => {
    const onClose = vi.fn();
    renderSheet(onClose);
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
    act(() => host.querySelector<HTMLButtonElement>("button[aria-hidden]")!.click());
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("takes the Escape that closes it, so the same press backs out of nothing else", () => {
    const onClose = vi.fn();
    renderSheet(onClose);
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => void document.body.dispatchEvent(escape));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(escape.defaultPrevented).toBe(true);
  });

  it("closes only the topmost stacked sheet on Escape", async () => {
    const closeLower = vi.fn();
    const closeUpper = vi.fn();
    act(() =>
      root.render(
        <>
          <Sheet label="Lower" onClose={closeLower}>
            <p>lower</p>
          </Sheet>
          <Sheet label="Upper" onClose={closeUpper}>
            <p>upper</p>
          </Sheet>
        </>,
      ),
    );
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
    expect(closeUpper).toHaveBeenCalledTimes(1);
    expect(closeLower).not.toHaveBeenCalled();

    act(() =>
      root.render(
        <Sheet label="Lower" onClose={closeLower}>
          <p>lower</p>
        </Sheet>,
      ),
    );
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
    expect(closeLower).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect((window.history.state as { kitSheets?: string[] }).kitSheets).toHaveLength(1));
  });

  const stacked = (withUpper: boolean) => (
    <>
      <Sheet label="Lower" onClose={() => {}}>
        <p>lower</p>
      </Sheet>
      {withUpper && (
        <Sheet label="Upper" onClose={() => {}}>
          <p>upper</p>
        </Sheet>
      )}
    </>
  );

  it("leaves no entry of its own when two stacked sheets close back to back, so one system back leaves the page", async () => {
    const page = { page: "under the sheets" };
    window.history.pushState(page, "");
    act(() => root.render(stacked(true)));
    expect((window.history.state as { kitSheets?: string[] }).kitSheets).toHaveLength(2);
    act(() => root.render(stacked(false)));
    act(() => root.render(null));
    await vi.waitFor(() => expect(window.history.state).toEqual(page));
  });

  it("opens a sheet on the page's own entry when it mounts while two closed sheets still step back", async () => {
    const page = { page: "under the sheets" };
    window.history.pushState(page, "");
    const closeLater = vi.fn();
    const browserBack = window.history.back.bind(window.history);
    const back = vi.spyOn(window.history, "back").mockImplementationOnce(() => {
      browserBack();
      act(() =>
        root.render(
          <Sheet label="Later" onClose={closeLater}>
            <p>later</p>
          </Sheet>,
        ),
      );
    });
    act(() => root.render(stacked(true)));
    act(() => root.render(null));
    await vi.waitFor(() => expect(window.history.state).toMatchObject({ ...page, kitSheets: [expect.anything()] }));
    expect(closeLater).not.toHaveBeenCalled();
    back.mockRestore();

    act(() => window.history.back());
    await vi.waitFor(() => expect(closeLater).toHaveBeenCalledTimes(1));
    expect(window.history.state).toEqual(page);
  });

  it("lets a page pushed in the press that closes a sheet take over the sheet's entry, so one back returns under it", async () => {
    const page = { page: "under the sheet" };
    window.history.pushState(page, "");
    const pageUrl = window.location.pathname;
    const pushed = vi.fn();
    act(() => root.render(stacked(false)));
    act(() => root.render(null));
    pushPage("/the-next-place", pushed);
    expect([window.location.pathname, window.history.state, pushed.mock.calls.length]).toEqual([
      "/the-next-place",
      {},
      1,
    ]);

    act(() => window.history.back());
    await vi.waitFor(() => expect(window.location.pathname).toBe(pageUrl));
    expect(window.history.state).toEqual(page);
  });

  it("holds a page pushed while a closed sheet still steps back until the step has landed, so the push is not lost", async () => {
    const page = { page: "under the sheet" };
    window.history.pushState(page, "");
    const pageUrl = window.location.pathname;
    const entriesUpToThePage = window.history.length;
    const pushed = vi.fn();
    const browserBack = window.history.back.bind(window.history);
    const back = vi.spyOn(window.history, "back").mockImplementationOnce(() => {
      browserBack();
      pushPage("/the-next-place", pushed);
    });
    act(() => root.render(stacked(false)));
    act(() => root.render(null));
    await vi.waitFor(() => expect(pushed).toHaveBeenCalledTimes(1));
    expect([window.location.pathname, window.history.state, window.history.length]).toEqual([
      "/the-next-place",
      {},
      entriesUpToThePage + 1,
    ]);
    back.mockRestore();

    act(() => window.history.back());
    await vi.waitFor(() => expect(window.location.pathname).toBe(pageUrl));
    expect(window.history.state).toEqual(page);
  });

  it("on a desktop closes from its own cross, never a back arrow", () => {
    const onClose = vi.fn();
    renderSheet(onClose);
    const closes = host.querySelectorAll<HTMLButtonElement>('button[aria-label="Close"]');
    expect(closes).toHaveLength(2);
    expect(host.querySelector('button[aria-label="Back"]')).toBeNull();
    act(() => closes[1]!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on the system back, which leaves the page under it where it was", () => {
    const onClose = vi.fn();
    renderSheet(onClose);
    // Its own entry, on top of the page's: the system back leaves that one where it was.
    expect((window.history.state as { kitSheets?: string[] }).kitSheets).toHaveLength(1);
    act(() => {
      window.history.replaceState(null, "");
      window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("a Sheet closed in the tick it opened", () => {
  it("steps back off its history entry once, even under React's double mount", () => {
    vi.useFakeTimers();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    act(() =>
      root.render(
        <StrictMode>
          <Sheet label="Deploy" onClose={() => {}}>
            <p>rows</p>
          </Sheet>
        </StrictMode>,
      ),
    );
    act(() => root.render(<StrictMode>{null}</StrictMode>));
    vi.runAllTimers();
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
    vi.useRealTimers();
    window.history.replaceState(null, "");
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
  });
});

describe("the day's clock, written once (live-qa-night-1 P3-8)", () => {
  it("writes when today ends, the time left and how long tomorrow lasts, a day's lengths in hours, never days", () => {
    const endsAt = new Date(2026, 9, 7, 21, 40).getTime() / 1000;
    expect(phraseText(dayEnds(endsAt))).toBe("Day ends 21:40");
    expect(phraseText(dayLeft(3_600))).toBe("1h left");
    expect(phraseText(dayLeft(24 * 3_600))).toBe("24h left");
    expect(phraseText(tomorrowLasts(12 * 3_600))).toBe("Tomorrow lasts 12h");
    expect(phraseText(tomorrowLasts(24 * 3_600))).toBe("Tomorrow lasts 24h");
    expect([dayEnds(undefined), dayLeft(undefined), tomorrowLasts(undefined)].map(phraseText)).toEqual([
      "Day ends —",
      "— left",
      "Tomorrow lasts —",
    ]);
  });
});

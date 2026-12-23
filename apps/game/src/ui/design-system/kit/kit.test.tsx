import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClockLine } from "./clock-line";
import { DayDial } from "./day-dial";
import { ListRow } from "./list-row";
import { Pill } from "./pill";
import { Portrait } from "./portrait";
import { shortfallLine, staminaShortfall } from "./reasons";
import { StoreBar } from "./store-bar";
import { words } from "./words";

const text = (markup: string) => new DOMParser().parseFromString(markup, "text/html").body.textContent ?? "";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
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

  it("counts a store's own limit in the same line", () => {
    expect(shortfallLine({ kind: "short", of: "labor", counted: "limit", held: 18_000, need: 24_000 })).toBe(
      words.needsOverLimit("24K", "Labor", "18K"),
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

describe("the day's clock, written once (live-qa-night-1 P3-8)", () => {
  it("writes when today ends, the time left and how long tomorrow lasts, a day's lengths in hours, never days", () => {
    const endsAt = new Date(2026, 9, 7, 21, 40).getTime() / 1000;
    expect(words.phraseText(words.dayEnds(endsAt))).toBe("Day ends 21:40");
    expect(words.phraseText(words.dayLeft(3_600))).toBe("1h left");
    expect(words.phraseText(words.dayLeft(24 * 3_600))).toBe("24h left");
    expect(words.phraseText(words.tomorrowLasts(12 * 3_600))).toBe("Tomorrow lasts 12h");
    expect(words.phraseText(words.tomorrowLasts(24 * 3_600))).toBe("Tomorrow lasts 24h");
    expect(
      [words.dayEnds(undefined), words.dayLeft(undefined), words.tomorrowLasts(undefined)].map(words.phraseText),
    ).toEqual(["Day ends —", "— left", "Tomorrow lasts —"]);
  });
});

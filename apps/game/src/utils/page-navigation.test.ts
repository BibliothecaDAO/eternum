import { afterEach, describe, expect, it } from "vitest";

import { keepLeavingCause, readPageOpenedAfter } from "./page-navigation";

const pageAfter = ({ discarded = false, navigation = "navigate" } = {}) =>
  ({
    sessionStorage: window.sessionStorage,
    document: { wasDiscarded: discarded },
    performance: { getEntriesByType: () => [{ type: navigation }] },
  }) as unknown as Window;

describe("the page's one way to reload", () => {
  afterEach(() => window.sessionStorage.clear());

  it("keeps why it reloaded for the page that opens next, which reads it once", () => {
    keepLeavingCause(window, "new-version");

    expect(readPageOpenedAfter(pageAfter({ navigation: "reload" }))).toBe("new-version");
    expect(readPageOpenedAfter(pageAfter({ navigation: "reload" }))).toBe("browser-reload");
  });

  it("names a reload nobody in the page asked for: the browser's own, or a tab it discarded", () => {
    expect(readPageOpenedAfter(pageAfter({ discarded: true }))).toBe("browser-discarded");
    expect(readPageOpenedAfter(pageAfter({ navigation: "reload" }))).toBe("browser-reload");
    expect(readPageOpenedAfter(pageAfter())).toBeNull();
  });
});

import { expect, it } from "vitest";
import { judgePanelGeometry } from "./panel-sweep-audit.mjs";

it("keeps held Tactics on separate rows and free slots beside one another", () => {
  const slot = (top, left, open = false) => ({
    open,
    rect: { left, top, right: left + 24, bottom: top + 24, width: 24, height: 24 },
  });
  const audit = (items) => judgePanelGeometry({ found: true, strips: [{ label: "Army", items }] });
  expect(audit([slot(0, 0), slot(28, 0), slot(56, 0, true), slot(56, 30, true)])).toEqual({ ok: true, failures: [] });
  for (const items of [
    [slot(0, 0), slot(16, 0)],
    [slot(0, 0, true), slot(0, 16, true)],
  ]) {
    expect(audit(items).failures.map(({ kind }) => kind)).toEqual(["tactic-overlap"]);
  }
});

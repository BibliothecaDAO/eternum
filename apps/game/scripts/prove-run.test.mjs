import { expect, it } from "vitest";

import { problemsOf } from "./prove-run.mjs";

const where = ({ name }) => ({ name });
const record = (name, more = {}) => ({ name, ready: true, presses: [{ status: "led" }], ...more });

it("holds a run complete only when every record is ready, every check holds and every press led", () => {
  expect(problemsOf([record("chat"), record("settings", { checks: [{ check: "whole", ok: true }] })], where)).toEqual(
    [],
  );
});

it("names each way a record falls short", () => {
  const cut = { check: "words whole", ok: false };
  const refused = { status: "failed", reason: "not on the page" };
  const away = { status: "unavailable", reason: "service down" };
  expect(
    problemsOf(
      [
        record("home", { ready: false }),
        record("shop", { error: "the page closed" }),
        record("chat", { checks: [cut] }),
        record("send", { presses: [refused, away] }),
      ],
      where,
    ),
  ).toEqual([
    { name: "home", problem: "not ready" },
    { name: "shop", problem: "the page closed" },
    { name: "chat", problem: "words whole", check: cut },
    { name: "send", problem: "failed", step: refused },
    { name: "send", problem: "unavailable", step: away },
  ]);
});

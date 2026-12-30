import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

import { stateSettles } from "./settles";

const DrawnLater = () => {
  const [word, setWord] = useState("before");
  useEffect(() => {
    const later = setTimeout(() => setWord("after"), 20);
    return () => clearTimeout(later);
  }, []);
  return word;
};

it("sees what a component draws while it waits", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<DrawnLater />));
  expect(host.textContent).toBe("before");
  await stateSettles(() => expect(host.textContent).toBe("after"));
  act(() => root.unmount());
});

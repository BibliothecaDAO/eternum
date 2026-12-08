import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, onTestFinished } from "vitest";

function CleansUp({ onCleanup }: { readonly onCleanup: () => void }) {
  useEffect(() => {
    return onCleanup;
  }, [onCleanup]);
  return <p>left mounted</p>;
}

const fileContainer = document.createElement("div");
const madeWithTheFile = createRoot(fileContainer);

describe("a React root in a test", () => {
  it("has committed a render outside act by the time render returns, leaving no commit for after the page goes", () => {
    const container = document.createElement("div");
    const root = createRoot(container);

    root.render(<p>committed</p>);

    expect(container.textContent).toBe("committed");
    root.unmount();
    expect(container.textContent).toBe("");
  });

  it("left mounted by its test is unmounted, its effects cleaned up, once that test ends", () => {
    let cleanedUp = false;
    createRoot(document.createElement("div")).render(<CleansUp onCleanup={() => (cleanedUp = true)} />);

    expect(cleanedUp).toBe(false);
    onTestFinished(() => expect(cleanedUp).toBe(true));
  });

  it.each(["first", "second"])("made with its file keeps rendering in every test of the file, here the %s", (turn) => {
    madeWithTheFile.render(<p>{turn}</p>);

    expect(fileContainer.textContent).toBe(turn);
  });
});

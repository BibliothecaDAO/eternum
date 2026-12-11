import { act, Component, Suspense, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { lazyComponent } from "./lazy-component";

const Page = ({ title }: { title: string }) => <h1>{title}</h1>;
type PageModule = { Page: typeof Page };

class Caught extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  render() {
    return this.state.error ? <p role="alert">{this.state.error}</p> : this.props.children;
  }
}

let host: HTMLDivElement;
let root: Root;

const show = async (View: ComponentType<{ title: string }>) => {
  host = document.createElement("div");
  root = createRoot(host);
  await act(async () =>
    root.render(
      <Caught>
        <Suspense fallback={<p>loading</p>}>
          <View title="Season" />
        </Suspense>
      </Caught>,
    ),
  );
  await act(async () => {});
  return host.innerHTML;
};

afterEach(() => act(() => root.unmount()));

it("draws the component its chunk holds", async () => {
  const load = () => Promise.resolve<PageModule>({ Page });
  expect(await show(lazyComponent(load, "Page"))).toBe("<h1>Season</h1>");
});

it("keeps the fallback, with no error, for a chunk the page is reloading for", async () => {
  const lostChunk = () => Promise.resolve(undefined as unknown as PageModule);
  expect(await show(lazyComponent(lostChunk, "Page"))).toBe("<p>loading</p>");
});

import { act, type ReactNode } from "react";
import type { Root, RootOptions } from "react-dom/client";
import { afterAll, afterEach, beforeEach, vi } from "vitest";

type RootLifetime = "test" | "file";

const roots = vi.hoisted(() => ({ mounted: new Map<Root, RootLifetime>(), lifetime: "file" as RootLifetime }));

vi.mock("react-dom/client", async (importOriginal) => {
  const client = await importOriginal<typeof import("react-dom/client")>();
  return {
    ...client,
    createRoot: (container: Element | DocumentFragment, options?: RootOptions) =>
      rootCommittingInAct(client.createRoot(container, options)),
  };
});

beforeEach(() => {
  roots.lifetime = "test";
});

afterEach(() => {
  roots.lifetime = "file";
  unmountRoots("test");
});

afterAll(() => {
  unmountRoots("file");
});

function unmountRoots(lifetime: RootLifetime): void {
  [...roots.mounted].filter(([, made]) => made === lifetime).forEach(([root]) => root.unmount());
}

function rootCommittingInAct(root: Root): Root {
  const committing: Root = {
    render: (children: ReactNode) => {
      act(() => {
        root.render(children);
      });
    },
    unmount: () => {
      roots.mounted.delete(committing);
      act(() => {
        root.unmount();
      });
    },
  };
  roots.mounted.set(committing, roots.lifetime);
  return committing;
}

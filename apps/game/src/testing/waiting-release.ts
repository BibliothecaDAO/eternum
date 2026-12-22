import { vi } from "vitest";

export const workerServing = (release: string) =>
  Object.assign(new EventTarget(), {
    state: "installed",
    postMessage: vi.fn((message: { type: string }, ports?: MessagePort[]) => {
      if (message.type === "RELEASE") ports![0].postMessage(release);
    }),
  });

export const releaseWaiting = () => {
  vi.stubEnv("PROD", true);
  const registration = Object.assign(new EventTarget(), {
    active: {},
    waiting: workerServing("release-b"),
    installing: null,
    update: vi.fn().mockResolvedValue(undefined),
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register: vi.fn().mockResolvedValue(registration) },
  });
  return registration;
};

export const withdrawRelease = () => {
  vi.unstubAllEnvs();
  Reflect.deleteProperty(navigator, "serviceWorker");
};

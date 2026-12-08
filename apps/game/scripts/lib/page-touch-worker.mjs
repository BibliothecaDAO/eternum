import { parentPort, workerData } from "node:worker_threads";

import { openPageDevTools, touchAtPhoneWidth, touchPoint } from "../client-playtest/browser-session.mjs";
import { runAgentBrowser } from "./agent-browser.mjs";

const { session, signal, replies } = workerData;
const answer = (reply) => {
  replies.postMessage(reply);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
};

let devTools = null;
try {
  devTools = await openPageDevTools({ run: (args) => runAgentBrowser(session, args) });
  answer({});
} catch (error) {
  answer({ error: String(error.message ?? error) });
}
const PHONE_TAP_MS = 60;
parentPort.on("message", ({ width, tap }) =>
  (tap ? touchPoint(devTools, tap, PHONE_TAP_MS) : touchAtPhoneWidth(devTools, width)).then(
    () => answer({}),
    (error) => answer({ error: String(error.message ?? error) }),
  ),
);

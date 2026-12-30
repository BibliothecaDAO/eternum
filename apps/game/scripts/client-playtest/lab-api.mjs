import { once } from "node:events";
import { createServer } from "node:http";

import { SOCIAL_PROVIDERS } from "@realms-world/identity";

const SIGNED_OUT_ANSWERS = {
  "/api/auth/get-session": [200, null],
  "/api/auth/providers": [200, { providers: SOCIAL_PROVIDERS }],
  "/api/profiles": [200, { profiles: {} }],
  "/api/directory/history": [200, { games: [], next: null, failures: [] }],
  "/api/guardian": [200, { accountClassHash: null, approver: null }],
  "/api/seasons/0/player": [200, { own: null }],
  "/api/seasons/1/players": [200, { profiles: {}, own: null }],
  "/api/blitz/queue": [401, { error: "unauthorized" }],
};

const NOT_THE_PAGES_OWN = [".invalid", ".brave.com"];

const isReportNoPageWaitsFor = ({ method, headers }) => method === "POST" && headers["sec-fetch-mode"] === "no-cors";

export async function startLabApi(owner) {
  const unanswered = new Set();
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://lab");
    if (isReportNoPageWaitsFor(request)) return void response.writeHead(204).end();
    const answer = SIGNED_OUT_ANSWERS[pathname];
    if (!answer) unanswered.add(`${request.method} ${pathname}`);
    const [status, body] = answer ?? [404, { error: "not_answered_in_the_lab" }];
    response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
  server.on("connect", (request, socket) => {
    socket.on("error", () => socket.destroy());
    const { hostname } = new URL(`https://${request.url}`);
    if (!NOT_THE_PAGES_OWN.some((suffix) => hostname.endsWith(suffix))) unanswered.add(`https://${hostname}`);
    socket.end("HTTP/1.1 502 Outside the lab\r\n\r\n");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  owner.adopt("lab API", () => {
    server.closeAllConnections();
    return new Promise((closed) => server.close(closed));
  });
  return { origin: `http://127.0.0.1:${server.address().port}`, unanswered };
}

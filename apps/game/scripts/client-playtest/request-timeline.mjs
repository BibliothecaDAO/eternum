const PAID_PATHS = /^\/api\/(auth|wallet|shop|directory)/;
const PAID_HOSTS = new Set(["api.zan.top", "prod-api-quoter.ekubo.org"]);

const isOnThePayPath = (url) => PAID_HOSTS.has(url.host) || PAID_PATHS.test(url.pathname);

export const requestNameOf = ({ url, method, postData }) => {
  const { host, pathname } = new URL(url);
  const asked = rpcOf(postData);
  if (!asked) return `${method} ${pathname.startsWith("/api/") ? pathname : host}`;
  const { contract_address: contract, entry_point_selector: selector } = asked.params?.request ?? {};
  return [method, host, asked.method, contract && short(contract), selector && short(selector)]
    .filter(Boolean)
    .join(" ");
};

const short = (felt) => felt.replace(/^0x0*/, "0x").slice(0, 8);

const rpcOf = (body) => {
  try {
    const asked = JSON.parse(body);
    return asked?.jsonrpc ? asked : null;
  } catch {
    return null;
  }
};

export function recordRequests(devTools) {
  const requests = new Map();
  const stop = devTools.onEvent(({ method, params }) => {
    if (method === "Network.requestWillBeSent" && isOnThePayPath(new URL(params.request.url)))
      requests.set(params.requestId, {
        name: requestNameOf(params.request),
        sentAt: params.wallTime * 1000,
        clock: params.timestamp,
      });
    const request = requests.get(params?.requestId);
    if (!request) return;
    if (method === "Network.responseReceived") request.status = params.response.status;
    if (method === "Network.loadingFinished" || method === "Network.loadingFailed")
      request.ms = Math.round((params.timestamp - request.clock) * 1000);
  });
  return {
    stop,
    since: (zero) =>
      [...requests.values()].map(({ name, sentAt, status, ms }) => ({
        at: Math.round(sentAt - zero),
        ms: ms ?? null,
        name,
        status: status ?? null,
      })),
    areAnswered: async () => {
      await devTools.send("Network.enable");
      return [...requests.values()].every(({ ms }) => ms !== undefined);
    },
    clear: () => requests.clear(),
  };
}

export const spreadOf = (values) => {
  const sorted = values.filter((value) => typeof value === "number").sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
  return { runs: sorted.length, median, min: sorted[0], max: sorted.at(-1) };
};

export const markFirst = (press, marks) => `(() => {
  const found = ${press};
  if (!found) return null;
  const now = () => performance.timeOrigin + performance.now();
  const pressedAt = now();
  const marks = {};
  const conditions = { ${Object.entries(marks)
    .map(([name, condition]) => `${JSON.stringify(name)}: () => ${condition}`)
    .join(", ")} };
  window.__payMarks = { pressedAt, marks };
  const look = () => {
    for (const [name, holds] of Object.entries(conditions))
      if (!(name in marks) && holds()) marks[name] = Math.round(now() - pressedAt);
    if (window.__payMarks.marks === marks && Object.keys(marks).length < Object.keys(conditions).length)
      requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  found.click();
  return pressedAt;
})()`;

export const MARKS_READ = "JSON.stringify(window.__payMarks ?? null)";

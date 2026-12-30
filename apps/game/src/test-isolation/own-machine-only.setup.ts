const fetchAnywhere = globalThis.fetch;
const OWN_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const isOutside = (address: string): boolean => {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname } = new URL(address);
  return protocol.startsWith("http") && !OWN_HOSTS.has(hostname);
};

globalThis.fetch = async (input, init) => {
  const address = input instanceof Request ? input.url : String(input);
  if (isOutside(address)) throw new TypeError(`fetch failed: a test reads no outside server (${address})`);
  return fetchAnywhere(input, init);
};

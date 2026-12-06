const CONNECT_WITHIN_MS = 10_000;
const CONNECTING = 0;

export const openWebSocket = (url: string): WebSocket => {
  const socket = new WebSocket(url);
  setTimeout(() => {
    if (socket.readyState === CONNECTING) socket.close();
  }, CONNECT_WITHIN_MS);
  return socket;
};

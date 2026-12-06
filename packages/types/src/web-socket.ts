const CONNECT_WITHIN_MS = 10_000;

export const openWebSocket = (url: string): WebSocket => {
  const socket = new WebSocket(url);
  const deadline = setTimeout(() => {
    if (socket.readyState === WebSocket.CONNECTING) socket.close();
  }, CONNECT_WITHIN_MS);
  const settle = () => clearTimeout(deadline);
  socket.addEventListener("open", settle, { once: true });
  socket.addEventListener("close", settle, { once: true });
  return socket;
};

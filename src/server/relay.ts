import { decodeFrame } from "../shared/signaling.ts";
import type { OpenSignaling } from "./xirsys.ts";

export interface RelaySocketData {
  peer: string;
}

/**
 * A stand-in for a Xirsys channel, for development and tests without Xirsys.
 * It lives in one process, so the hosted app never uses it.
 */
export function createRelay() {
  const tokens = new Map<string, string>();
  const peers = new Map<string, Bun.ServerWebSocket<RelaySocketData>>();

  const open: OpenSignaling = async (peer, origin) => {
    const token = crypto.randomUUID();
    tokens.set(token, peer);
    setTimeout(() => tokens.delete(token), 60_000).unref();
    return { signalUrl: `${origin.replace(/^http/, "ws")}/v2/${token}`, iceServers: [] };
  };

  return {
    open,
    /** Upgrades a `/v2/<token>` request. Returns false for any other request. */
    upgrade(request: Request, server: Bun.Server<RelaySocketData>): boolean {
      const token = new URL(request.url).pathname.match(/^\/v2\/([a-f0-9-]{36})$/)?.[1];
      const peer = token && tokens.get(token);
      return peer ? server.upgrade(request, { data: { peer } }) : false;
    },
    websocket: {
      open(socket) {
        peers.get(socket.data.peer)?.close(1000, "replaced");
        peers.set(socket.data.peer, socket);
      },
      message(socket, message) {
        const text = String(message);
        if (text.startsWith('{"t":"ping"')) {
          socket.send(text.replace('"ping"', '"pong"'));
          return;
        }
        const frame = decodeFrame(text);
        // A peer can only speak for itself.
        if (frame?.from === socket.data.peer) peers.get(frame.to)?.send(text);
      },
      close(socket) {
        if (peers.get(socket.data.peer) === socket) peers.delete(socket.data.peer);
      },
    } satisfies Bun.WebSocketHandler<RelaySocketData>,
  };
}

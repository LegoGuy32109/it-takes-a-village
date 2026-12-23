import { ticketPeer } from "../shared/signaling.ts";
import type { OpenSignaling } from "./xirsys.ts";

/** `POST /api/village/connect` gives a display or a phone its signaling ticket. */
export function createConnectHandler(open: OpenSignaling | null) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
    }
    const peer = ticketPeer(await request.json().catch(() => null));
    if (!peer) return new Response("Expected a kind and an id.", { status: 400 });
    if (!open) {
      console.error("[village:signal] XIRSYS_IDENT, XIRSYS_SECRET and XIRSYS_CHANNEL are not set");
      return new Response("Signaling is not configured.", { status: 503 });
    }
    try {
      const ticket = await open(peer, new URL(request.url).origin);
      return Response.json(ticket, { headers: { "cache-control": "no-store" } });
    } catch (error) {
      console.error("[village:signal]", error);
      return new Response("Signaling is unavailable.", { status: 502 });
    }
  };
}

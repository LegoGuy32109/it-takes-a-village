/**
 * Signaling between a display and its phones, in the frames a Xirsys channel
 * speaks. Every peer joins the one channel in `XIRSYS_CHANNEL`. A display is
 * named after its join code, so a phone that knows the code can address it, and
 * no server has to remember which rooms are open.
 */

export type RtcSignal = RTCIceCandidateInit | RTCSessionDescriptionInit;

/** A phone says hello until the display answers with an offer. */
export type PeerSignal = { kind: "hello" } | { kind: "rtc"; signal: RtcSignal };

/** What the browser needs to open its signaling socket. */
export interface SignalingTicket {
  signalUrl: string;
  iceServers: RTCIceServer[];
}

export interface TicketRequest {
  kind: "display" | "controller";
  /** The display's join code, or the phone's client id. */
  id: string;
}

const CODE = /^\d{6}$/;
const CLIENT_ID = /^[a-f0-9-]{36}$/;
const PEER = /^(display-\d{6}|player-[a-f0-9-]{36})$/;

export const displayPeer = (code: string) => `display-${code}`;
export const playerPeer = (clientId: string) => `player-${clientId}`;

/** The peer a ticket is for, or null when the request is not valid. */
export function ticketPeer(value: unknown): string | null {
  const request = value as Partial<TicketRequest> | null;
  if (typeof request?.id !== "string") return null;
  if (request.kind === "display" && CODE.test(request.id)) {
    return displayPeer(request.id);
  }
  if (request.kind === "controller" && CLIENT_ID.test(request.id)) {
    return playerPeer(request.id);
  }
  return null;
}

export function encodeFrame(from: string, to: string, payload: PeerSignal): string {
  return JSON.stringify({
    t: "u",
    m: { f: from, o: "message", t: to },
    p: { from, ...payload },
  });
}

/** Reads a message frame. Presence, heartbeat and malformed frames give null. */
export function decodeFrame(
  raw: unknown,
): { from: string; to: string; payload: PeerSignal } | null {
  if (typeof raw !== "string") return null;
  let frame;
  try {
    frame = JSON.parse(raw);
  } catch {
    return null;
  }
  if (frame?.t !== "u" || frame.m?.o !== "message") return null;
  // Xirsys may put the channel in front of the sender: `<channel>/<peer>`.
  const named = String(frame.m.f ?? "").split("/").pop() ?? "";
  const from = PEER.test(named) ? named : frame.p?.from;
  const to = frame.m.t;
  if (typeof from !== "string" || !PEER.test(from)) return null;
  if (typeof to !== "string" || !PEER.test(to)) return null;
  if (frame.p?.kind === "hello") return { from, to, payload: { kind: "hello" } };
  if (frame.p?.kind === "rtc" && frame.p.signal && typeof frame.p.signal === "object") {
    return { from, to, payload: { kind: "rtc", signal: frame.p.signal } };
  }
  return null;
}

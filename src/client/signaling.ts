import {
  decodeFrame,
  displayPeer,
  encodeFrame,
  type PeerSignal,
  playerPeer,
  type RtcSignal,
  type SignalingTicket,
  type TicketRequest,
} from "../shared/signaling.ts";

const RETRY_MS = [300, 1000, 2500, 5000];
const HELLO_INTERVAL_MS = 2000;
const NO_ROOM_AFTER_MS = 10_000;
const PING_INTERVAL_MS = 30_000;
const MAX_QUEUED = 128;

interface SignalingOptions {
  kind: "display" | "controller";
  code: string;
  clientId: string;
  /** New ICE servers, each time the socket connects. */
  onTicket(ticket: SignalingTicket): void;
  onOpen(): void;
  onClose(): void;
  onError(error: unknown): void;
  /** Display only: a phone asks for an offer. */
  onHello(peer: string): void;
  onSignal(peer: string, signal: RtcSignal): void;
  /** Phone only: no display has answered the code yet. */
  onNoRoom(): void;
}

export type Signaling = ReturnType<typeof openSignaling>;

/**
 * One browser's place in the signaling channel. The socket reconnects on its
 * own and never touches the WebRTC connections, so a dropped socket does not
 * end a game.
 */
export function openSignaling(options: SignalingOptions) {
  const isDisplay = options.kind === "display";
  const display = displayPeer(options.code);
  const self = isDisplay ? display : playerPeer(options.clientId);
  const ticketRequest: TicketRequest = {
    kind: options.kind,
    id: isDisplay ? options.code : options.clientId,
  };

  let socket: WebSocket | null = null;
  let closed = false;
  let failures = 0;
  let queue: string[] = [];
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let helloTimer: ReturnType<typeof setInterval> | undefined;
  let noRoomTimer: ReturnType<typeof setTimeout> | undefined;
  let missedPongs = 0;

  const pingTimer = setInterval(() => {
    if (socket?.readyState !== WebSocket.OPEN) return;
    if (missedPongs >= 2) {
      socket.close();
      return;
    }
    missedPongs += 1;
    socket.send(JSON.stringify({ t: "ping", ts: Date.now() }));
  }, PING_INTERVAL_MS);

  function retry() {
    if (closed) return;
    const delay = RETRY_MS[Math.min(failures, RETRY_MS.length - 1)];
    failures += 1;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void connect(), delay);
  }

  async function connect() {
    let ticket: SignalingTicket;
    try {
      const response = await fetch("/api/village/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(ticketRequest),
      });
      if (!response.ok) throw new Error(await response.text());
      ticket = await response.json() as SignalingTicket;
    } catch (error) {
      if (closed) return;
      options.onError(error);
      retry();
      return;
    }
    if (closed) return;
    options.onTicket(ticket);

    const next = new WebSocket(ticket.signalUrl);
    socket = next;
    next.addEventListener("open", () => {
      if (socket !== next) return;
      failures = 0;
      missedPongs = 0;
      const waiting = queue;
      queue = [];
      for (const frame of waiting) next.send(frame);
      if (helloTimer !== undefined) post(display, { kind: "hello" });
      options.onOpen();
    });
    next.addEventListener("message", (event) => {
      if (socket !== next) return;
      missedPongs = 0;
      receive(event.data);
    });
    next.addEventListener("close", () => {
      if (socket !== next) return;
      socket = null;
      options.onClose();
      retry();
    });
  }

  function receive(raw: unknown) {
    const frame = decodeFrame(raw);
    if (!frame || frame.to !== self) return;
    // A phone listens only to its own display, and a display only to phones.
    if (isDisplay ? !frame.from.startsWith("player-") : frame.from !== display) return;
    if (frame.payload.kind === "hello") {
      if (isDisplay) options.onHello(frame.from);
      return;
    }
    if (!isDisplay) stopHello();
    options.onSignal(frame.from, frame.payload.signal);
  }

  function post(to: string, payload: PeerSignal) {
    const frame = encodeFrame(self, to, payload);
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(frame);
    } else if (payload.kind === "rtc") {
      queue = [...queue, frame].slice(-MAX_QUEUED);
    }
  }

  function stopHello() {
    clearInterval(helloTimer);
    clearTimeout(noRoomTimer);
    helloTimer = undefined;
  }

  /** Phone only: ask the display for an offer until one arrives. */
  function hello() {
    if (closed || isDisplay || helloTimer !== undefined) return;
    const send = () => post(display, { kind: "hello" });
    helloTimer = setInterval(send, HELLO_INTERVAL_MS);
    noRoomTimer = setTimeout(options.onNoRoom, NO_ROOM_AFTER_MS);
    send();
  }

  void connect();
  hello();

  return {
    hello,
    send: (peer: string, signal: RtcSignal) => post(peer, { kind: "rtc", signal }),
    close() {
      closed = true;
      stopHello();
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      const open = socket;
      socket = null;
      open?.close();
    },
  };
}

import { expect, test } from "bun:test";
import { createConnectHandler } from "../../src/server/connect.ts";
import { createRelay, type RelaySocketData } from "../../src/server/relay.ts";
import { openXirsys } from "../../src/server/xirsys.ts";
import { encodeFrame } from "../../src/shared/signaling.ts";

const ENV = { XIRSYS_IDENT: "me", XIRSYS_SECRET: "shh", XIRSYS_CHANNEL: "village" };
const PHONE_ID = "0b8f9a52-3b0c-4c53-9a53-6b0f4f0f9a11";

const ask = (body: unknown) =>
  new Request("https://village.example/api/village/connect", {
    method: "POST",
    body: JSON.stringify(body),
  });

test("Xirsys gives a token, a host and ICE servers", async () => {
  const calls: string[] = [];
  const open = openXirsys(ENV, async (url, init) => {
    calls.push(`${init.method} ${url.replace("https://global.xirsys.net", "")}`);
    expect(new Headers(init.headers).get("authorization")).toBe(`Basic ${btoa("me:shh")}`);
    const v = url.includes("/_token/")
      ? "tok"
      : url.includes("/_host/")
      ? "wss://eu.xirsys.net/ws/"
      : { iceServers: { urls: ["turn:eu.xirsys.net"], username: "u", credential: "c" } };
    return Response.json({ s: "ok", v });
  });
  const response = await createConnectHandler(open)(ask({ kind: "display", id: "112345" }));
  expect(await response.json()).toEqual({
    signalUrl: "wss://eu.xirsys.net/ws/v2/tok",
    iceServers: [{ urls: ["turn:eu.xirsys.net"], username: "u", credential: "c" }],
  });
  expect(calls.toSorted()).toEqual([
    "GET /_host/village?type=signal&k=display-112345",
    "PUT /_token/village?k=display-112345&expire=60",
    "PUT /_turn/village?webrtc=1&expire=14400",
  ]);
});

test("a failure at Xirsys answers 502 and keeps its reason in the log", async () => {
  const open = openXirsys(ENV, async () => Response.json({ s: "error", v: "secret detail" }));
  const response = await createConnectHandler(open)(ask({ kind: "display", id: "112345" }));
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("secret detail");
});

test("missing settings, a bad request and a GET are refused", async () => {
  expect(openXirsys({ ...ENV, XIRSYS_SECRET: " " })).toBeNull();
  const handler = createConnectHandler(null);
  expect((await handler(ask({ kind: "display", id: "112345" }))).status).toBe(503);
  expect((await handler(ask({ kind: "display", id: "x" }))).status).toBe(400);
  expect((await handler(new Request("https://village.example/"))).status).toBe(405);
});

test("the relay carries a frame to the peer it names, once per token holder", async () => {
  const relay = createRelay();
  using server = Bun.serve<RelaySocketData>({
    port: 0,
    fetch: (request, server) =>
      relay.upgrade(request, server) ? undefined : new Response("no", { status: 404 }),
    websocket: relay.websocket,
  });
  const join = async (peer: string) => {
    const { signalUrl } = await relay.open(peer, server.url.origin);
    const socket = new WebSocket(signalUrl);
    await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
    return socket;
  };
  const next = (socket: WebSocket) =>
    new Promise<string>((resolve) =>
      socket.addEventListener("message", (event) => resolve(String(event.data)), { once: true })
    );
  const phone = `player-${PHONE_ID}`;
  const displaySocket = await join("display-112345");
  const phoneSocket = await join(phone);

  const received = next(displaySocket);
  phoneSocket.send(encodeFrame("display-112345", "display-112345", { kind: "hello" }));
  const hello = encodeFrame(phone, "display-112345", { kind: "hello" });
  phoneSocket.send(hello);
  expect(await received).toBe(hello);

  const pong = next(phoneSocket);
  phoneSocket.send('{"t":"ping","ts":7}');
  expect(await pong).toBe('{"t":"pong","ts":7}');

  expect((await fetch(`${server.url}v2/${crypto.randomUUID()}`)).status).toBe(404);
});

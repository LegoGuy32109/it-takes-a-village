import { expect, test } from "bun:test";
import { decodeFrame, displayPeer, encodeFrame, playerPeer, ticketPeer } from "../../src/shared/signaling.ts";

const phone = playerPeer("0b8f9a52-3b0c-4c53-9a53-6b0f4f0f9a11");
const display = displayPeer("112345");

test("a frame survives the trip", () => {
  const signal = { type: "offer", sdp: "v=0" } as const;
  expect(decodeFrame(encodeFrame(display, phone, { kind: "rtc", signal }))).toEqual({
    from: display,
    to: phone,
    payload: { kind: "rtc", signal },
  });
});

test("the channel may name itself in front of the sender", () => {
  const frame = JSON.parse(encodeFrame(phone, display, { kind: "hello" }));
  frame.m.f = `village/${phone}`;
  expect(decodeFrame(JSON.stringify(frame))?.from).toBe(phone);
});

test("other frames are ignored", () => {
  for (const raw of [
    "",
    "nonsense",
    "null",
    '{"t":"pong","ts":1}',
    JSON.stringify({ t: "u", m: { f: "village/__sys__", o: "peers" }, p: { users: [phone] } }),
    JSON.stringify({ t: "u", m: { f: phone, o: "message", t: "everyone" }, p: { kind: "hello" } }),
    encodeFrame("stranger", display, { kind: "hello" }),
    new Uint8Array(4),
  ]) {
    expect(decodeFrame(raw)).toBeNull();
  }
});

test("a ticket needs a valid code or client id", () => {
  expect(ticketPeer({ kind: "display", id: "112345" })).toBe(display);
  expect(ticketPeer({ kind: "controller", id: phone.slice("player-".length) })).toBe(phone);
  expect(ticketPeer({ kind: "display", id: "12&k=x" })).toBeNull();
  expect(ticketPeer({ kind: "controller", id: "112345" })).toBeNull();
  expect(ticketPeer({ kind: "host", id: "112345" })).toBeNull();
  expect(ticketPeer(null)).toBeNull();
});

// A display and a phone, in Chromium, on the page that `bun run build` made.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { type Browser, chromium, type Page } from "playwright";
import { createConnectHandler } from "../../src/server/connect.ts";
import { createRelay, type RelaySocketData } from "../../src/server/relay.ts";

const relay = createRelay();
const server = Bun.serve<RelaySocketData>({
  port: 0,
  routes: { "/api/village/connect": createConnectHandler(relay.open) },
  async fetch(request, server) {
    if (relay.upgrade(request, server)) return;
    const { pathname } = new URL(request.url);
    const file = Bun.file(`dist${pathname === "/" ? "/index.html" : pathname}`);
    return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  },
  websocket: relay.websocket,
});

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
  await server.stop(true);
});

async function openPage(path: string, viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL(path, server.url).href);
  return { page, errors, close: () => context.close() };
}

const joinCode = async (display: Page) =>
  (await display.getByText(/^\d{6}$/).first().textContent())!;

const openPhone = (code: string) => openPage(`/?code=${code}`, { width: 844, height: 390 });

test("a phone joins, names itself, starts the game and returns after a reload", async () => {
  const display = await openPage("/");
  await display.page.getByText("Room open").waitFor();
  const code = await joinCode(display.page);
  const phone = await openPhone(code);

  await phone.page.getByText("Host Controller").waitFor();
  await phone.page.getByLabel("Host name").fill("Avery");
  await phone.page.getByRole("button", { name: "Save Name" }).click();
  await display.page.getByText("Avery").waitFor();

  await phone.page.reload();
  await phone.page.getByText("Host Controller").waitFor();
  await display.page.getByText("Host controller connected.").waitFor();
  expect(await phone.page.getByLabel("Host name").inputValue()).toBe("Avery");

  await phone.page.getByRole("button", { name: /start/i }).click();
  await phone.page.getByLabel("Movement joystick").waitFor();
  await display.page.locator("canvas").waitFor();

  expect([...display.errors, ...phone.errors]).toEqual([]);
  await phone.close();
  await display.close();
});

test("a second phone joins as a player, and leaving takes it off the screen", async () => {
  const display = await openPage("/");
  await display.page.getByText("Room open").waitFor();
  const code = await joinCode(display.page);
  const host = await openPhone(code);
  await host.page.getByText("Host Controller").waitFor();
  const player = await openPhone(code);
  await player.page.getByLabel("Player name").fill("Robin");
  await player.page.getByRole("button", { name: "Save Name" }).click();
  await display.page.getByText("Robin").waitFor();
  await player.page.getByRole("button", { name: "Disconnect" }).click();
  await display.page.getByText("Robin").waitFor({ state: "detached" });
  await Promise.all([display, host, player].map((page) => page.close()));
});

test("a phone with an unknown code says so", async () => {
  const phone = await openPhone("112345");
  await phone.page.getByText("No display has answered this code yet.").first().waitFor();
  await phone.close();
});

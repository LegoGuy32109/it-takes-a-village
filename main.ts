// The local server. On Vercel the page is static and `api/` holds the functions.
import page from "./src/client/index.html";
import { handleClientLog } from "./src/server/client-log.ts";
import { createConnectHandler } from "./src/server/connect.ts";
import { createRelay, type RelaySocketData } from "./src/server/relay.ts";
import { openXirsys } from "./src/server/xirsys.ts";

const relay = createRelay();

const server = Bun.serve<RelaySocketData>({
  port: Number(Bun.env.PORT ?? 8000),
  development: Bun.env.NODE_ENV !== "production",
  routes: {
    "/": page,
    "/api/village/connect": createConnectHandler(openXirsys() ?? relay.open),
    "/api/village/client-log": handleClientLog,
  },
  fetch(request, server) {
    if (relay.upgrade(request, server)) return;
    return new Response("Not found", { status: 404 });
  },
  websocket: relay.websocket,
});

console.log(`Listening on ${server.url}`);

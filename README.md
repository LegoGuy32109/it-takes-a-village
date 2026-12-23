# It Takes a Village

A party game for one big screen and everyone's phones. Open the page on the big
screen, scan its QR code with a phone, and play. The phones talk to the screen
directly over WebRTC.

## Run it

```bash
bun install
bun run dev      # http://localhost:8000
bun run check    # types
bun run test     # unit tests
bun run e2e      # a display and a phone in Chromium
```

Without settings, the local server carries the signaling itself. That works
between devices on one network. To use Xirsys, copy `.env.example` to `.env` and
fill it in.

## How it fits together

```text
src/client/   The page: Preact, PixiJS and Tailwind, bundled by Bun
src/server/   The two API routes, and the local stand-in for Xirsys
src/shared/   Types, game state and signaling frames used by both
api/          The same two routes as Vercel functions
main.ts       The local server
```

The server never knows which rooms are open, because two requests can reach two
different Vercel instances. A display joins the Xirsys channel under its join
code, as `display-<code>`. A phone sends a hello to that name until the display
answers with a WebRTC offer. After that the game does not need signaling: when
its socket drops, it reconnects and the players stay in.

## Deploy

Vercel runs `bun run build`, serves `dist/` as static files and runs `api/` on
Bun. Set `XIRSYS_IDENT`, `XIRSYS_SECRET` and `XIRSYS_CHANNEL` on the project.
Give the channel to this app alone, since its peers all share it.

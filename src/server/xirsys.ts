import type { SignalingTicket } from "../shared/signaling.ts";

const API = "https://global.xirsys.net";
/** A display stays open for a whole party, and each new phone needs its TURN credentials. */
const ICE_LIFETIME_SECONDS = 4 * 60 * 60;

/** Gives a peer the address of its signaling socket and its ICE servers. */
export type OpenSignaling = (peer: string, origin: string) => Promise<SignalingTicket>;

/** Xirsys, or null when its three variables are not all set. */
export function openXirsys(
  env: Record<string, string | undefined> = Bun.env,
  fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch,
): OpenSignaling | null {
  const ident = env.XIRSYS_IDENT?.trim();
  const secret = env.XIRSYS_SECRET?.trim();
  const channel = env.XIRSYS_CHANNEL?.trim();
  if (!ident || !secret || !channel) return null;

  const authorization = `Basic ${btoa(`${ident}:${secret}`)}`;
  const path = encodeURIComponent(channel);

  async function call(method: string, route: string): Promise<unknown> {
    const response = await fetcher(`${API}${route}`, {
      method,
      headers: { authorization },
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json().catch(() => null) as { s?: string; v?: unknown } | null;
    if (!response.ok || body?.s !== "ok") {
      throw new Error(`Xirsys ${method} ${route.split("?")[0]} failed: ${response.status}`);
    }
    return body.v;
  }

  return async (peer) => {
    const [token, host, ice] = await Promise.all([
      call("PUT", `/_token/${path}?k=${peer}&expire=60`),
      call("GET", `/_host/${path}?type=signal&k=${peer}`),
      call("PUT", `/_turn/${path}?webrtc=1&expire=${ICE_LIFETIME_SECONDS}`),
    ]);
    if (typeof token !== "string" || typeof host !== "string") {
      throw new Error("Xirsys returned no token or host");
    }
    const servers = (ice as { iceServers?: RTCIceServer | RTCIceServer[] } | null)?.iceServers;
    return {
      signalUrl: `${host.replace(/\/+$/, "")}/v2/${token}`,
      iceServers: servers ? [servers].flat() : [],
    };
  };
}

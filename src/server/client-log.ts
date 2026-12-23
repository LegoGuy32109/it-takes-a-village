const MAX_BODY_BYTES = 16_384;

/** `POST /api/village/client-log` puts a browser's diagnostics in the server log. */
export async function handleClientLog(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  }
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) {
    return new Response("Log payload too large.", { status: 413 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return new Response("Invalid log payload.", { status: 400 });
  }

  console.info("[village:client]", {
    at: new Date().toISOString(),
    ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
    ua: request.headers.get("user-agent") ?? "unknown",
    payload,
  });
  return new Response(null, { status: 204 });
}

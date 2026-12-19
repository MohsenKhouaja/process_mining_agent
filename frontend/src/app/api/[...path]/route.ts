import type { NextRequest } from "next/server";

/**
 * Same-origin proxy to the backend. The browser never sees the backend URL or the shared secret:
 * both live in server-side env vars (OBSERVE_BACKEND_URL, OBSERVE_SHARED_SECRET).
 * Streams (SSE) pass straight through.
 */
export const maxDuration = 300;

const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "te", "upgrade", "host", "content-length", "accept-encoding"]);

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const base = process.env.OBSERVE_BACKEND_URL;
  if (!base) return Response.json({ error: { code: "not_configured", message: "OBSERVE_BACKEND_URL is not set." } }, { status: 503 });
  const { path } = await ctx.params;
  const url = `${base.replace(/\/$/, "")}/api/${path.map(encodeURIComponent).join("/")}${req.nextUrl.search}`;

  const headers = new Headers();
  req.headers.forEach((v, k) => {
    if (!HOP.has(k.toLowerCase()) && !k.toLowerCase().startsWith("x-forwarded") && !k.toLowerCase().startsWith("x-vercel")) headers.set(k, v);
  });
  const secret = process.env.OBSERVE_SHARED_SECRET;
  if (secret) headers.set("x-observe-secret", secret);

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  let upstream: Response;
  try {
    upstream = await fetch(url, { method: req.method, headers, body: hasBody ? await req.arrayBuffer() : undefined, signal: req.signal, cache: "no-store" });
  } catch {
    return Response.json({ error: { code: "backend_unreachable", message: "The analysis server is unreachable right now." } }, { status: 502 });
  }
  const out = new Headers();
  upstream.headers.forEach((v, k) => {
    if (!HOP.has(k.toLowerCase()) && k.toLowerCase() !== "content-encoding") out.set(k, v);
  });
  out.set("cache-control", "no-cache, no-transform");
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export { proxy as GET, proxy as POST };

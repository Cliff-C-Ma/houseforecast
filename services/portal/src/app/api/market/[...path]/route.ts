import { NextRequest, NextResponse } from "next/server";

const MARKET_URL = process.env.NEXT_PUBLIC_MARKET_URL || "http://localhost:8080";

export async function request(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params;
  const url = new URL(`/${path.join("/")}`, MARKET_URL);
  req.nextUrl.searchParams.forEach((v, k) => url.searchParams.set(k, v));

  const headers = new Headers();
  for (const [k, v] of req.headers.entries()) {
    if (!["host", "connection"].includes(k.toLowerCase())) headers.set(k, v);
  }

  try {
    const init: RequestInit = { method: req.method, headers };
    if (req.method !== "GET" && req.method !== "HEAD") {
      init.body = req.body;
      (init as any).duplex = "half";
    }
    const resp = await fetch(url, init);

    const ct = resp.headers.get("content-type") || "application/json";
    const passHeaders = new Headers();
    for (const [k, v] of resp.headers.entries()) {
      const kl = k.toLowerCase();
      if (["content-type", "content-disposition", "content-length", "cache-control"].includes(kl)) {
        passHeaders.set(k, v);
      }
    }

    if (ct.includes("application/json")) {
      return NextResponse.json(await resp.json(), { status: resp.status, headers: passHeaders });
    } else {
      const body = await resp.arrayBuffer();
      passHeaders.set("content-type", ct);
      return new NextResponse(body, { status: resp.status, headers: passHeaders });
    }
  } catch (e) {
    return NextResponse.json(
      { error: { code: "UPSTREAM_UNAVAILABLE", message: String(e) } },
      { status: 502 }
    );
  }
}

export const GET = request;
export const POST = request;
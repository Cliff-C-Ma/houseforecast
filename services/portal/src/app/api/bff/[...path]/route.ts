import { NextRequest, NextResponse } from "next/server";

const BFF_URL = process.env.NEXT_PUBLIC_BFF_URL || "http://localhost:8001";

export async function request(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params;
  const url = new URL(`/${path.join("/")}`, BFF_URL);
  req.nextUrl.searchParams.forEach((v, k) => url.searchParams.set(k, v));

  const headers = new Headers();
  for (const [k, v] of req.headers.entries()) {
    if (!["host", "connection"].includes(k.toLowerCase())) headers.set(k, v);
  }

  try {
    const init: RequestInit = {
      method: req.method,
      headers,
    };
    if (req.method !== "GET" && req.method !== "HEAD") {
      init.body = req.body;
      (init as any).duplex = "half";
    }
    const resp = await fetch(url, init);
    const ct = resp.headers.get("content-type") || "application/json";
    if (ct.includes("application/json")) {
      return NextResponse.json(await resp.json(), { status: resp.status });
    } else {
      return new NextResponse(await resp.arrayBuffer(), { status: resp.status, headers: { "content-type": ct } });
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
export const PUT = request;
export const DELETE = request;
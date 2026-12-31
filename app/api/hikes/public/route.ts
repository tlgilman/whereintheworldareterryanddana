import { NextRequest, NextResponse } from "next/server";
import { getHikes } from "@/lib/google-sheets";
import { HIKE_PUBLIC_VERSION, normalizeHike, type Hike } from "@/lib/hikes";

// Public hike list. It never reads the session, so a shared cache cannot hand one visitor another view.
// No email, request, or hidden row is included. Query strings are refused because Amplify caches by them.
const PUBLIC_CACHE = "public, max-age=0, s-maxage=600, stale-while-revalidate=86400";
const NO_STORE = "private, no-store";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (request.nextUrl.search) {
    return NextResponse.json(
      { error: "Failed to fetch hikes" },
      { status: 400, headers: { "Cache-Control": NO_STORE } },
    );
  }
  try {
    const { hikes, present } = await getHikes();
    const normalized = hikes
      .map((hike) => normalizeHike(hike))
      .filter((hike): hike is Hike => hike !== null);
    // version lets the client notice an older cached body. Bump HIKE_PUBLIC_VERSION
    // when the hike shape changes again. Do not add a query string: this route refuses them.
    return NextResponse.json(
      { version: HIKE_PUBLIC_VERSION, hikes: normalized },
      { headers: { "Cache-Control": present ? PUBLIC_CACHE : NO_STORE } },
    );
  } catch (error) {
    console.error("Error fetching public hikes:", error);
    return NextResponse.json(
      { error: "Failed to fetch hikes" },
      { status: 500, headers: { "Cache-Control": NO_STORE } },
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { loadPhotoList, photosWithoutEmails } from "@/lib/photo-list";

// A public copy of the photo list for the home page and for signed-out visitors.
// It never reads the session, so a shared cache cannot hand one visitor another visitor's view.
// Amplify Hosting keeps a response that allows shared caching at the edge:
// https://docs.aws.amazon.com/amplify/hosting/userguide/caching.html
// Fresh for 10 minutes, then the last good copy may be served for up to a day while a new one is fetched.
// The site is quiet, so a short edge lifetime would usually expire before the next visitor arrived.
const PUBLIC_CACHE = "public, max-age=0, s-maxage=600, stale-while-revalidate=86400";
const NO_STORE = "private, no-store";

// Do not prerender this route. A build without Google credentials must not fail or save an empty list.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  // Query strings are part of the Amplify cache key. A made-up query would miss the cache and read Google again.
  if (request.nextUrl.search) {
    return NextResponse.json(
      { error: "Failed to fetch photos" },
      { status: 400, headers: { "Cache-Control": NO_STORE } }
    );
  }

  try {
    const { photos, complete } = await loadPhotoList();
    return NextResponse.json(photosWithoutEmails(photos), {
      headers: { "Cache-Control": complete ? PUBLIC_CACHE : NO_STORE },
    });
  } catch (error) {
    console.error("Error fetching public photos:", error);
    return NextResponse.json(
      { error: "Failed to fetch photos" },
      { status: 500, headers: { "Cache-Control": NO_STORE } }
    );
  }
}
